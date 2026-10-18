# 固定保护配置助手：只处理本项目配置根内的对象，不执行任意命令、不读取其他路径。
# 秘密只经标准输入进入内存；明文不写入参数、环境变量、历史或临时文件。
param(
  [Parameter(Mandatory = $true)][string]$Root
)

# 输出一条稳定结果并结束；只输出稳定编号与密文或明文，不输出异常正文。
# 显式按 UTF-8 写出，避免中文路径或内容被控制台编码改写。
function Write-Result {
  param([bool]$Ok, [string]$Code, [string]$Data)
  $payload = @{ ok = $Ok }
  if ($Code) { $payload.error = $Code }
  if ($Data) { $payload.data = $Data }
  $json = $payload | ConvertTo-Json -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
}

# 从标准输入按 UTF-8 读取一次请求；不是合法 JSON 对象时返回空，不把输入当代码执行。
function Read-Request {
  $reader = [System.IO.StreamReader]::new([Console]::OpenStandardInput(), [System.Text.Encoding]::UTF8)
  $raw = $reader.ReadToEnd()
  if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
  try { return ($raw | ConvertFrom-Json) } catch { return $null }
}

# 规范化并核验目标路径：必须位于配置根内、父目录存在且不是链接、自身也不是链接。
function Resolve-Target {
  param([string]$ConfigRoot, [string]$Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
  if ($Path -match '[\*\?\[\]]') { return $null }
  if (-not [System.IO.Path]::IsPathRooted($Path)) { return $null }
  $rootFull = [System.IO.Path]::GetFullPath($ConfigRoot).TrimEnd('\') + '\'
  $target = [System.IO.Path]::GetFullPath($Path)
  if (-not $target.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
  $parent = [System.IO.Path]::GetDirectoryName($target)
  if (-not (Test-Path -LiteralPath $parent -PathType Container)) { return $null }
  $parentItem = Get-Item -LiteralPath $parent -Force
  if ($parentItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { return $null }
  if (Test-Path -LiteralPath $target) {
    $item = Get-Item -LiteralPath $target -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { return $null }
  }
  return $target
}

# 用当前用户范围保护明文并原子替换目标文件；临时文件只保存密文。
# Move-Item 的访问被拒属于非终止错误，必须显式 -ErrorAction Stop 才会进入 catch；
# 替换后再核对目标存在且长度等于本次密文，两者都满足才返回成功；失败时清理临时密文。
function Invoke-Protect {
  param([string]$Target, [string]$Base64)
  $temporary = $null
  try {
    $plain = [Convert]::FromBase64String($Base64)
    $scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
    $cipher = [System.Security.Cryptography.ProtectedData]::Protect($plain, $null, $scope)
    $temporary = $Target + '.tmp-' + [Guid]::NewGuid().ToString('n')
    [System.IO.File]::WriteAllBytes($temporary, $cipher)
    Move-Item -LiteralPath $temporary -Destination $Target -Force -ErrorAction Stop
    $temporary = $null
    $written = Get-Item -LiteralPath $Target -Force -ErrorAction Stop
    if ($written.Length -ne $cipher.Length) { return $false }
    return $true
  } catch {
    return $false
  } finally {
    if ($null -ne $temporary -and (Test-Path -LiteralPath $temporary)) {
      Remove-Item -LiteralPath $temporary -Force -ErrorAction SilentlyContinue
    }
  }
}

# 读取并解密配置对象，返回明文；失败返回空，不输出异常正文。
function Invoke-Unprotect {
  param([string]$Target)
  try {
    $cipher = [System.IO.File]::ReadAllBytes($Target)
    $scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser
    $plain = [System.Security.Cryptography.ProtectedData]::Unprotect($cipher, $null, $scope)
    return [Convert]::ToBase64String($plain)
  } catch {
    return $null
  }
}

# 核验目录目标：必须是配置根的直接子目录且不是链接，避免影响其他目录权限。
function Resolve-RootChild {
  param([string]$ConfigRoot, [string]$Path)
  if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
  $rootFull = [System.IO.Path]::GetFullPath($ConfigRoot).TrimEnd('\') + '\'
  $target = [System.IO.Path]::GetFullPath($Path).TrimEnd('\')
  if (-not $target.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
  if ($target.Substring($rootFull.Length) -match '[\\/]') { return $null }
  if (-not (Test-Path -LiteralPath $target -PathType Container)) { return $null }
  $item = Get-Item -LiteralPath $target -Force
  if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) { return $null }
  return $target
}

# 只对本次新建的配置子目录设置当前用户与 SYSTEM 的完全控制并关闭继承，不改其他目录。
# 使用安全标识符而不是账户名，避免依赖名称解析。
function Invoke-Harden {
  param([string]$Target)
  try {
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $system = New-Object System.Security.Principal.SecurityIdentifier('S-1-5-18')
    foreach ($sid in @($currentUser, $system)) {
      $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl',
        'ContainerInherit, ObjectInherit', 'None', 'Allow')
      $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $Target -AclObject $acl
    return $true
  } catch {
    return $false
  }
}

$request = Read-Request
if ($null -eq $request) { Write-Result -Ok $false -Code 'INVALID_INPUT'; exit 0 }
# 只加载系统自带的数据保护程序集；加载失败即报告不可用，不改执行策略、不安装其他组件。
try {
  Add-Type -AssemblyName System.Security -ErrorAction Stop
} catch {
  Write-Result -Ok $false -Code 'PROTECTION_UNAVAILABLE'
  exit 0
}
if ($request.mode -eq 'harden') {
  $child = Resolve-RootChild -ConfigRoot $Root -Path ([string]$request.path)
  if ($null -eq $child) { Write-Result -Ok $false -Code 'SCOPE_DENIED'; exit 0 }
  if (Invoke-Harden -Target $child) { Write-Result -Ok $true } else { Write-Result -Ok $false -Code 'HARDEN_FAILED' }
  exit 0
}
$target = Resolve-Target -ConfigRoot $Root -Path ([string]$request.path)
if ($null -eq $target) { Write-Result -Ok $false -Code 'SCOPE_DENIED'; exit 0 }
if ($request.mode -eq 'protect') {
  if ([string]::IsNullOrEmpty([string]$request.data)) { Write-Result -Ok $false -Code 'INVALID_INPUT'; exit 0 }
  if (Invoke-Protect -Target $target -Base64 ([string]$request.data)) {
    Write-Result -Ok $true
  } else {
    Write-Result -Ok $false -Code 'PROTECTION_FAILED'
  }
  exit 0
}
if ($request.mode -eq 'unprotect') {
  $data = Invoke-Unprotect -Target $target
  if ($null -eq $data) { Write-Result -Ok $false -Code 'UNPROTECTION_FAILED' } else { Write-Result -Ok $true -Data $data }
  exit 0
}
Write-Result -Ok $false -Code 'UNSUPPORTED_MODE'
exit 0
