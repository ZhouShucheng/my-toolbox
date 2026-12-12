/// 平台凭据保险库：Cookie / 第三方密钥只在设备上加密保存。
///
/// Android 用 Keystore 包装的 AES-GCM；iOS 计划 Keychain；Web 不提供。
abstract interface class CredentialVault {
  /// 当前平台是否能安全保存凭据。
  bool get supported;

  /// 读取全部凭据：平台名 → 明文 Cookie。
  Future<Map<String, String>> loadAll();

  Future<void> save(String platform, String value);

  Future<void> remove(String platform);
}

/// 不支持安全存储的平台：所有读写都是空操作。
class UnsupportedCredentialVault implements CredentialVault {
  const UnsupportedCredentialVault();

  @override
  bool get supported => false;

  @override
  Future<Map<String, String>> loadAll() async => const {};

  @override
  Future<void> save(String platform, String value) async {}

  @override
  Future<void> remove(String platform) async {}
}
