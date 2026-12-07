import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { promisify } from 'node:util'
import { appendLiveMedia } from '../src/audio.ts'
import {
  downloadExtractedAudio,
  extractAudioFromVideo,
  findLocalVideo
} from '../src/audio-download.ts'
import type { MediaSource } from '../src/platform.ts'

const execFileAsync = promisify(execFile)
const root = await mkdtemp(join(tmpdir(), 'audio-test-'))

after(async () => {
  await rm(root, { recursive: true, force: true })
})

const video = join(root, 'source.mp4')

await execFileAsync('ffmpeg', [
  '-y',
  '-f',
  'lavfi',
  '-i',
  'color=c=red:s=320x240:d=2',
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=440:duration=2',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-c:a',
  'aac',
  '-shortest',
  video
])
test('实况动图追加视频与抽轨音频条目', () => {
  const items: MediaSource[] = [
    {
      index: 0,
      kind: 'image',
      label: '1440×1920',
      fileNameBase: '作品_1',
      source: 'https://p3.douyinpic.com/a.webp'
    }
  ]
  const motionMs = appendLiveMedia(
    items,
    [{ source: 'https://v.douyin.com/live1.mp4', label: '实况动图 1', durationMs: 2200 }],
    'douyin_1'
  )
  assert.equal(motionMs, 2200)
  assert.equal(items.length, 3)
  assert.equal(items[1]?.kind, 'video')
  assert.equal(items[1]?.fileNameBase, 'douyin_1_live1')
  assert.equal(items[2]?.kind, 'audio')
  assert.equal(items[2]?.fileNameBase, 'douyin_1_live1_音频')
  assert.equal(items[2]?.extractFromBase, 'douyin_1_live1')
  assert.equal(items[2]?.label, '音频（AAC_抽轨）')
})

test('无损抽轨只保留 aac 音轨', async () => {
  const output = join(root, 'extracted.m4a')
  const size = await extractAudioFromVideo(video, output, AbortSignal.timeout(30_000))
  assert.ok(size > 0)

  const probe = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,codec_name',
    '-of',
    'csv=p=0',
    output
  ])
  assert.equal(probe.stdout.trim(), 'aac,audio')
})

test('无音轨视频返回 NO_MEDIA', async () => {
  const silent = join(root, 'silent.mp4')
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=32x32:d=1',
    '-frames:v',
    '1',
    '-c:v',
    'libx264',
    silent
  ])
  await assert.rejects(
    () => extractAudioFromVideo(silent, join(root, 'silent.m4a'), AbortSignal.timeout(30_000)),
    /没有音轨/
  )
})

test('findLocalVideo 找到重命名后的视频', async () => {
  const dir = await mkdtemp(join(root, 'find-'))
  const renamed = join(dir, '作品_320×240.mp4')
  await copyFile(video, renamed)
  assert.equal(await findLocalVideo(dir, '作品'), renamed)
  assert.equal(await findLocalVideo(dir, '别的'), null)
})

test('复用已下载视频抽轨，不触发二次下载', async () => {
  const dir = await mkdtemp(join(root, 'reuse-'))
  await copyFile(video, join(dir, '作品_320×240.mp4'))
  const item: MediaSource = {
    index: 1,
    kind: 'audio',
    label: '音频（AAC）',
    fileNameBase: '作品_音频',
    source: 'https://example.invalid/video.mp4',
    extractFromBase: '作品'
  }
  let downloads = 0
  const result = await downloadExtractedAudio(item, dir, AbortSignal.timeout(30_000), async () => {
    downloads += 1
  })
  assert.equal(downloads, 0)
  assert.equal(result.fileName, '作品_音频.m4a')
  assert.equal(result.label, '音频（AAC_抽轨）')
  const probe = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,codec_name',
    '-of',
    'csv=p=0',
    join(dir, result.fileName)
  ])
  assert.equal(probe.stdout.trim(), 'aac,audio')
})

test('没有本地视频时才下载源视频，并清理临时文件', async () => {
  const dir = await mkdtemp(join(root, 'temp-'))
  const item: MediaSource = {
    index: 1,
    kind: 'audio',
    label: '音频（AAC）',
    fileNameBase: '作品_音频',
    source: 'https://example.invalid/video.mp4'
  }
  const result = await downloadExtractedAudio(
    item,
    dir,
    AbortSignal.timeout(30_000),
    async (_source, base) => {
      await writeFile(join(dir, `${base}_1080p.mp4`), await readFile(video))
    }
  )
  assert.equal(result.fileName, '作品_音频.m4a')
  assert.equal(result.label, '音频（AAC_抽轨）')
  assert.ok(result.size > 0)
  assert.deepEqual(await readdirNames(dir), ['作品_音频.m4a'])
})

async function readdirNames(dir: string) {
  return (await readdir(dir)).sort()
}
