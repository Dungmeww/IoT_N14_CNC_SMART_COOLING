param([ValidateSet('Set','Read')][string]$Mode='Set') # Khai báo và kiểm kiểu các tham số mà tệp lệnh nhận vào.
Set-StrictMode -Version Latest # Bật kiểm tra PowerShell nghiêm ngặt để phát hiện biến hoặc thuộc tính không hợp lệ.
$ErrorActionPreference='Stop' # Dừng xử lý ngay khi có lỗi để không tiếp tục với dữ liệu chưa được xác minh.
$ProgressPreference='SilentlyContinue' # Tắt thông báo tiến độ để kênh đầu ra chỉ chứa dữ liệu giao thức.
. (Join-Path $PSScriptRoot 'temporary-mqtt-header.ps1') # Hoàn thiện tham số, điều kiện hoặc cấu trúc dữ liệu của bước xử lý.

# Chỉ lưu bản mã hóa DPAPI trong hồ sơ Local, ngoài source.
$root=Join-Path ([Environment]::GetFolderPath([Environment+SpecialFolder]::LocalApplicationData)) 'IoT-CNC\profiles\local' # Xác định thư mục gốc bằng các thành phần đường dẫn đã chọn.
$file=Join-Path $root 'telegram-token.dpapi' # Xác định đường dẫn tệp bằng các thành phần đường dẫn đã chọn.
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value # Lưu hoặc cập nhật mã tài khoản Windows cho các bước xử lý tiếp theo.
$secure=$null;$plain=$null;$ptr=[IntPtr]::Zero;$stream=$null;$bytes=$null # Lưu hoặc cập nhật secure cho các bước xử lý tiếp theo.
$stage='private-path' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
try { # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
    # Cửa sổ mở từ app có thể kế thừa PSModulePath của PowerShell khác.
    $stage='load-windows-security' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
    Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1') -ErrorAction Stop # Gọi Import-Module để thực hiện bước kiểm tra hoặc thao tác đã chọn.
    if(-not [IO.Directory]::Exists($root)){throw 'PRIVATE_ROOT_MISSING'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    if(([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
    if($Mode -eq 'Set'){ # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
        if(-not [Environment]::UserInteractive){throw 'INTERACTIVE_REQUIRED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $stage='secure-input' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        $secure=Read-Host 'Nhập Telegram Bot Token (không hiện trên màn hình)' -AsSecureString # Lưu hoặc cập nhật secure cho các bước xử lý tiếp theo.
        $stage='validate-input' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure) # Lưu hoặc cập nhật ptr cho các bước xử lý tiếp theo.
        $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) # Lưu hoặc cập nhật bộ đệm dữ liệu đã giải mã cho các bước xử lý tiếp theo.
        if($plain -cnotmatch '^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$'){throw 'TOKEN_FORMAT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $stage='dpapi-protect' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        $encrypted=ConvertFrom-SecureString $secure # Lưu hoặc cập nhật encrypted cho các bước xử lý tiếp theo.
        $bytes=[Text.Encoding]::ASCII.GetBytes($encrypted) # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        if([IO.File]::Exists($file)){throw 'TOKEN_ALREADY_CONFIGURED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $stage='create-private-file' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        $stream=[IO.FileStream]::new($file,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]'Read, Write', # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
            [IO.FileShare]::Read,4096,[IO.FileOptions]::None,(New-HeaderAcl $sid)) # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
        $stage='validate-file-acl' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        $stage='write-private-file' # Lưu hoặc cập nhật stage cho các bước xử lý tiếp theo.
        $stream.Write($bytes,0,$bytes.Length);$stream.Flush($true) # Thực hiện lời gọi hoặc truyền dữ liệu từ đối tượng đang xử lý.
        [Console]::Out.WriteLine('TELEGRAM_TOKEN_CONFIGURED') # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
    }else{ # Xử lý nhánh thay thế khi điều kiện phía trước không đạt.
        if(-not [IO.File]::Exists($file)){throw 'TOKEN_MISSING'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        if(([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint)){throw 'PATH_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $stream=[IO.FileStream]::new($file,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read) # Lưu hoặc cập nhật luồng trao đổi dữ liệu cho các bước xử lý tiếp theo.
        Assert-HeaderAcl ($stream.GetAccessControl()) $sid # Gọi Assert-HeaderAcl để thực hiện bước kiểm tra hoặc thao tác đã chọn.
        if($stream.Length -lt 100 -or $stream.Length -gt 4096){throw 'TOKEN_FILE_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $bytes=[byte[]]::new([int]$stream.Length);$offset=0 # Lưu hoặc cập nhật bộ đệm byte cho các bước xử lý tiếp theo.
        while($offset -lt $bytes.Length){$n=$stream.Read($bytes,$offset,$bytes.Length-$offset);if($n -eq 0){throw 'TOKEN_FILE_REJECTED'};$offset+=$n} # Lặp thao tác đọc hoặc kiểm tra tới khi đạt điều kiện kết thúc.
        $encrypted=[Text.Encoding]::ASCII.GetString($bytes) # Lưu hoặc cập nhật encrypted cho các bước xử lý tiếp theo.
        $secure=ConvertTo-SecureString $encrypted # Lưu hoặc cập nhật secure cho các bước xử lý tiếp theo.
        $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure) # Lưu hoặc cập nhật ptr cho các bước xử lý tiếp theo.
        $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) # Lưu hoặc cập nhật bộ đệm dữ liệu đã giải mã cho các bước xử lý tiếp theo.
        if($plain -cnotmatch '^[0-9]{6,20}:[A-Za-z0-9_-]{25,100}$'){throw 'TOKEN_FORMAT_REJECTED'} # Từ chối thao tác bằng lỗi nếu điều kiện kiểm tra không đạt.
        $output=[Text.Encoding]::ASCII.GetBytes($plain) # Lưu hoặc cập nhật đường dẫn đầu ra cho các bước xử lý tiếp theo.
        try{$pipe=[Console]::OpenStandardOutput();$pipe.Write($output,0,$output.Length);$pipe.Flush()} # Thực hiện thao tác có bắt lỗi và bảo đảm đi qua phần dọn dẹp.
        finally{[Array]::Clear($output,0,$output.Length)} # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    } # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    exit 0 # Kết thúc tiến trình với mã kết quả quy định.
}catch{ # Bắt lỗi và chỉ trả thông tin lỗi được phép xuất ra ngoài.
    $reason=$_.Exception.Message # Lưu hoặc cập nhật reason cho các bước xử lý tiếp theo.
    if($reason -notin @('PRIVATE_ROOT_MISSING','PATH_REJECTED','INTERACTIVE_REQUIRED','TOKEN_FORMAT_REJECTED','TOKEN_ALREADY_CONFIGURED','TOKEN_MISSING','TOKEN_FILE_REJECTED','ACL_REJECTED')){$reason='PRIVATE_STORAGE_ERROR'} # Kiểm điều kiện chủ sở hữu hoặc quyền truy cập trước khi dùng tài nguyên.
    [Console]::Error.Write('Private Telegram token unavailable: '+$reason+'; stage='+$stage+'; type='+$_.Exception.GetType().Name+'; HRESULT='+$_.Exception.HResult+' (redacted)');exit 1 # Áp dụng kiểu dữ liệu hoặc lời gọi .NET cho bước xử lý hiện tại.
}finally{ # Luôn dọn tài nguyên tạm hoặc xóa bộ đệm bí mật khi rời khối xử lý.
    if($stream){$stream.Dispose()} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    if($bytes){[Array]::Clear($bytes,0,$bytes.Length)} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    if($ptr -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    if($secure){$secure.Dispose()} # Chỉ xử lý nhánh này khi biểu thức điều kiện cho kết quả đúng.
    $plain=$null # Lưu hoặc cập nhật bộ đệm dữ liệu đã giải mã cho các bước xử lý tiếp theo.
} # Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
