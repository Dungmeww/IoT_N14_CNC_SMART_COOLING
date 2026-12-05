param([ValidateSet('Set','Read')][string]$Mode='Set')
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1')

# Chỉ lưu bản mã hóa DPAPI trong hồ sơ Local, ngoài source.
$root=Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)) 'IoT-CNC\profiles\local'
$file=Join-Path $root 'telegram-token.dpapi'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$secure=$null;$plain=$null;$ptr=[IntPtr]::Zero;$stream=$null;$bytes=$null
$stage='private-path'
try {
    # Cửa sổ mở từ app có thể kế thừa PSModulePath của PowerShell khác.
    $stage='load-windows-security'
    Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop
    if(-not [IO.Directory]::Exists($root)){throw 'PRIVATE_ROOT_MISSING'}
    if(([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'}
    if($Mode -eq 'Set'){
        if(-not [Environment]::UserInteractive){throw 'INTERACTIVE_REQUIRED'}
        $stage='secure-input'
        $secure=Read-Host 'Nhập Telegram Bot Token (không hiện trên màn hình)' -AsSecureString
        $stage='validate-input'
        $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        if($plain -cnotmatch '^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$'){throw 'TOKEN_FORMAT_REJECTED'}
        $stage='dpapi-protect'
        $encrypted=ConvertFrom-SecureString $secure
        $bytes=[Text.Encoding]::ASCII.GetBytes($encrypted)
        if([IO.File]::Exists($file)){throw 'TOKEN_ALREADY_CONFIGURED'}
        $stage='create-private-file'
        $stream=[IO.FileStream]::new($file,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write',
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid))
        $stage='validate-file-acl'
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid
        $stage='write-private-file'
        $stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)
        [Console]::Out.WriteLine('TELEGRAM_TOKEN_CONFIGURED')
    }else{
        if(-not [IO.File]::Exists($file)){throw 'TOKEN_MISSING'}
        if(([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'}
        $stream=[IO.FileStream]::new($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid
        if($stream.Length -lt 100 -or $stream.Length -gt 4096){throw 'TOKEN_FILE_REJECTED'}
        $bytes=[byte[]]::new([int]$stream.Length);$offset=0
        while($offset -lt $bytes.Length){$n=$stream.Read($bytes,$offset,$bytes.Length-$offset);if($n -eq 0){throw 'TOKEN_FILE_REJECTED'};$offset+=$n}
        $encrypted=[Text.Encoding]::ASCII.GetString($bytes)
        $secure=ConvertTo-SecureString $encrypted
        $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        if($plain -cnotmatch '^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$'){throw 'TOKEN_FORMAT_REJECTED'}
        $output=[Text.Encoding]::ASCII.GetBytes($plain)
        try{$pipe=[Console]::OpenStandardOutput();$pipe.Write($output,0,$output.Length);$pipe.Flush()}
        finally{[Array]::Clear($output,0,$output.Length)}
    }
    exit 0
}catch{
    $reason=$_.Exception.Message
    if($reason -notin @('PRIVATE_ROOT_MISSING','PATH_REJECTED','INTERACTIVE_REQUIRED','TOKEN_FORMAT_REJECTED','TOKEN_ALREADY_CONFIGURED','TOKEN_MISSING','TOKEN_FILE_REJECTED','ACL_REJECTED')){$reason='PRIVATE_STORAGE_ERROR'}
    [Console]::Error.Write('Private Telegram token unavailable: '+$reason+'; stage='+$stage+'; type='+$_.Exception.GetType().Name+'; HRESULT='+$_.Exception.HResult+' (redacted)');exit 1
}finally{
    if($stream){$stream.Dispose()}
    if($bytes){[Array]::Clear($bytes,0,$bytes.Length)}
    if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
    if($secure){$secure.Dispose()}
    $plain=$null
}
