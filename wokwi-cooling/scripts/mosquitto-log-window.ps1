param( # Nhận đường dẫn từ launcher, không nhận mật khẩu.
    [Parameter(Mandatory=$true)][string]$NodeExecutable, # Dùng đúng Node đang chạy bản chính.
    [Parameter(Mandatory=$true)][string]$SessionDirectory, # Chỉ đọc log của phiên đã đăng nhập.
    [Parameter(Mandatory=$true)][int]$OwnerPid # Theo dõi đúng launcher sở hữu cửa sổ.
) # Kết thúc khai báo tham số.
$ErrorActionPreference = 'Stop' # Báo lỗi khởi tạo để launcher ghi nhận và tiếp tục demo.
Add-Type -AssemblyName System.Windows.Forms # Nạp cửa sổ gốc Windows.
Add-Type -AssemblyName System.Drawing # Nạp màu sắc và font chữ.
$folder = Join-Path $SessionDirectory 'mosquitto-log' # Giữ toàn bộ log trong thư mục phiên.
$log = Join-Path $folder 'observer.stdout.log' # Lưu bản tin MQTT và log broker đã lọc.
$errors = Join-Path $folder 'observer.stderr.log' # Giữ lỗi riêng, không trộn vào dữ liệu thiết bị.
$stopFile = Join-Path $folder 'stop.signal' # Nhận yêu cầu đóng từ launcher.
$readerStop = $stopFile # Cùng tín hiệu giúp bộ đọc tự thoát cả khi form bị kết thúc cưỡng bức.
$readyFile = Join-Path $folder 'ready.json' # Báo form đã thực sự hiện ra.
$owner = Get-Process -Id $OwnerPid -ErrorAction Stop # Từ chối mở cửa sổ mồ côi khi launcher đã thoát.
$ownerStarted = $owner.StartTime.ToUniversalTime().Ticks # Phát hiện PID được tái sử dụng sau khi launcher kết thúc.
$reader = $null; $timer = $null; $form = $null # Giữ tài nguyên để luôn dọn ở khối finally.
try { # Bảo đảm đóng bộ đọc kể cả khi tạo form bị lỗi.
    $scriptPath = Join-Path $PSScriptRoot 'mosquitto-log.cjs' # Dùng mã nguồn chính bên cạnh script này.
    $reader = Start-Process -FilePath $NodeExecutable -ArgumentList @(('"' + $scriptPath + '"'), ('"' + $SessionDirectory + '"'), ('"' + $readerStop + '"')) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errors -PassThru # Chỉ mở bộ quan sát, không tạo thêm broker.
    $form = New-Object System.Windows.Forms.Form # Tạo cửa sổ log tùy chọn.
    $form.Text = 'Mosquitto Local - BOOST / ACK / telemetry' # Đặt tên rõ ràng để dễ tìm trên thanh tác vụ.
    $form.Size = New-Object System.Drawing.Size(790, 310) # Dành vùng vừa đủ đọc bản tin.
    $form.StartPosition = 'Manual' # Đặt vị trí không chiếm toàn màn hình.
    $form.TopMost = $true # Giữ cửa sổ log thấy được khi Chrome và VS Code mở tiếp sau đăng nhập.
    $form.Location = New-Object System.Drawing.Point(8, [Math]::Max(0, [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Height - 320)) # Hiện gần góc dưới bên trái.
    $label = New-Object System.Windows.Forms.Label # Tạo hướng dẫn ngắn phía trên.
    $label.Dock = 'Top'; $label.Height = 34 # Chừa chỗ cho nhãn hướng dẫn.
    $label.Text = 'Log MQTT thật | BOOST -> ACK -> TELEMETRY | Đóng cửa sổ chỉ dừng xem log' # Giải thích cách theo dõi và tác dụng của nút đóng.
    $box = New-Object System.Windows.Forms.RichTextBox # Tạo vùng log có thể cuộn và sao chép.
    $box.Dock = 'Fill'; $box.ReadOnly = $true; $box.WordWrap = $false # Giữ nguyên dòng và ngăn sửa nội dung.
    $box.BackColor = [System.Drawing.Color]::FromArgb(14, 23, 32) # Dùng nền tối để dễ đọc.
    $box.ForeColor = [System.Drawing.Color]::LightCyan # Tạo độ tương phản cho log.
    $box.Font = New-Object System.Drawing.Font('Consolas', 9) # Căn thẳng các trường dữ liệu.
    $form.Controls.Add($box); $form.Controls.Add($label) # Gắn vùng log và hướng dẫn vào form.
    $script:lastText = '' # Tránh vẽ lại khi không có dòng mới.
    $timer = New-Object System.Windows.Forms.Timer # Cập nhật trong luồng giao diện Windows.
    $timer.Interval = 500 # Đọc dữ liệu mỗi nửa giây.
    $timer.Add_Tick({ # Theo dõi vòng đời launcher và phần cuối log.
        $runningOwner = Get-Process -Id $OwnerPid -ErrorAction SilentlyContinue # Chỉ tìm launcher của phiên.
        if ((Test-Path -LiteralPath $stopFile) -or !$runningOwner -or $runningOwner.StartTime.ToUniversalTime().Ticks -ne $ownerStarted) { $form.Close(); return } # Tự đóng khi launcher dừng hoặc bị tắt đột ngột.
        try { # Không để tệp đang được ghi làm treo giao diện.
            $stream = [System.IO.File]::Open($log, 'Open', 'Read', 'ReadWrite') # Cho phép bộ quan sát tiếp tục ghi.
            try { # Luôn giải phóng handle đọc.
                [void]$stream.Seek([Math]::Max(0, $stream.Length - 65536), 'Begin') # Chỉ đọc tối đa 64 KiB cuối để không tăng bộ nhớ theo thời gian.
                $textReader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8) # Giải mã tiếng Việt theo UTF-8.
                try { $text = $textReader.ReadToEnd() } finally { $textReader.Dispose() } # Đọc hết phần cuối và đóng bộ đọc.
            } finally { $stream.Dispose() } # Không giữ khóa tệp giữa hai nhịp.
            $text = (($text -split '\r?\n' | Select-Object -Last 200) -join [Environment]::NewLine) # Giữ tối đa 200 dòng trên màn hình.
            if ($text -ne $script:lastText) { $script:lastText = $text; $box.Text = $text; $box.SelectionStart = $box.TextLength; $box.ScrollToCaret() } # Cuộn theo log mới.
            if ($reader.HasExited) { $label.Text = 'Bộ đọc log đã dừng. Demo vẫn chạy; xem observer.stderr.log trong thư mục phiên.' } # Báo đúng trạng thái nếu bộ đọc lỗi.
        } catch { $label.Text = 'Đang chờ log của phiên Local...' } # Cho phép thời điểm bộ đọc chưa tạo tệp.
    }) # Kết thúc nhịp cập nhật.
    $form.Add_Shown({ # Chỉ báo sẵn sàng khi Windows đã hiển thị form.
        @{pid=$PID; readerPid=$reader.Id; session=$SessionDirectory; shownAt=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $readyFile -Encoding UTF8 # Ghi bằng chứng cửa sổ đã mở.
    }) # Kết thúc sự kiện hiển thị.
    $timer.Start() # Bắt đầu theo dõi log.
    [System.Windows.Forms.Application]::Run($form) # Duy trì cửa sổ cho đến khi người dùng hoặc launcher đóng.
} finally { # Dọn riêng tài nguyên quan sát, không dừng Mosquitto hoặc máy CNC.
    if ($timer) { $timer.Stop(); $timer.Dispose() } # Ngừng nhịp giao diện.
    Set-Content -LiteralPath $readerStop -Value 'stop' -Encoding ASCII # Yêu cầu bộ đọc tự đóng MQTT trước.
    if ($reader -and !$reader.HasExited) { if (!$reader.WaitForExit(2500)) { $reader.Kill(); $reader.WaitForExit(1000) | Out-Null } } # Chỉ dừng tiến trình Node do chính form tạo nếu không thoát kịp.
    if ($reader) { $reader.Dispose() } # Giải phóng handle tiến trình con.
    if ($form) { $form.Dispose() } # Giải phóng tài nguyên cửa sổ Windows.
} # Kết thúc dọn tài nguyên.
