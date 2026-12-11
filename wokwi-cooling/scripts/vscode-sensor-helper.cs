// Standalone project helper. No Codex/Sky, browser, MQTT or simulator internals.
using System; // Nạp namespace System cần cho helper Windows.
using System.Collections.Generic; // Nạp namespace System.Collections.Generic cần cho helper Windows.
using System.Diagnostics; // Nạp namespace System.Diagnostics cần cho helper Windows.
using System.Globalization; // Nạp namespace System.Globalization cần cho helper Windows.
using System.IO; // Nạp namespace System.IO cần cho helper Windows.
using System.Linq; // Nạp namespace System.Linq cần cho helper Windows.
using System.Threading; // Nạp namespace System.Threading cần cho helper Windows.
using System.Web.Script.Serialization; // Nạp namespace System.Web.Script.Serialization cần cho helper Windows.
using System.Windows.Automation; // Nạp namespace System.Windows.Automation cần cho helper Windows.
using System.ComponentModel; // Nạp namespace System.ComponentModel cần cho helper Windows.
using System.Runtime.ExceptionServices; // Nạp namespace System.Runtime.ExceptionServices cần cho helper Windows.
using System.Runtime.InteropServices; // Nạp namespace System.Runtime.InteropServices cần cho helper Windows.
using System.Text; // Nạp namespace System.Text cần cho helper Windows.

// Helper Windows xác minh đúng Wokwi rồi đọc/ghi thanh nhiệt ds1 qua UI Automation.
class VscodeSensorHelper { // Khai báo lớp helper xác minh phiên Wokwi và điều khiển thanh ds1.
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
    static string Phase="initial"; // Khai báo Phase để lưu dữ liệu hoặc trạng thái của bước xử lý.
    static bool WriteApplied=false; // Khai báo WriteApplied để lưu dữ liệu hoặc trạng thái của bước xử lý.
    // Lấy phần tử giao diện phù hợp trong phạm vi được chỉ định.
    static List<AutomationElement> Find(AutomationElement parent, Condition condition, TreeScope scope) { // Hàm Find: tìm các phần tử thỏa điều kiện trong đúng phạm vi cửa sổ.
        return parent.FindAll(scope, condition).Cast<AutomationElement>().ToList(); // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static bool Visible(AutomationElement e) { // Hàm Visible: kiểm phần tử còn hiển thị và có thể thao tác.
        try { return !e.Current.IsOffscreen && e.Current.IsEnabled; } // Thực hiện bước xử lý có bắt lỗi.
        catch(ElementNotAvailableException) { return false; } // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static Dictionary<string, object> Describe(AutomationElement e) { // Hàm Describe: đọc metadata phần tử mà không thay đổi giá trị.
        object p; // Khai báo p để lưu dữ liệu hoặc trạng thái của bước xử lý.
        var d = new Dictionary<string, object> { // Khai báo d để lưu dữ liệu hoặc trạng thái của bước xử lý.
            {"name",e.Current.Name}, {"automation_id",e.Current.AutomationId}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"type",e.Current.ControlType.ProgrammaticName}, {"visible",!e.Current.IsOffscreen}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"range_pattern",e.TryGetCurrentPattern(RangeValuePattern.Pattern,out p)} // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
        }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        return d; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static string Short(string value,int limit=200) { // Hàm Short: giới hạn độ dài thông tin chẩn đoán.
        return value!=null && value.Length>limit?value.Substring(0,limit):value; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static object ErrorMetadata(Exception error) { // Hàm ErrorMetadata: chuyển lỗi thành metadata được phép ghi nhận.
        return new {type=error.GetType().FullName,message=Short(error.Message)}; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static object EnumerationErrorMetadata(Exception error,int attempt) { // Hàm EnumerationErrorMetadata: thu metadata lỗi duyệt phần tử để chẩn đoán.
        string site="unknown",stack=null,message=error.Message;int? index=null;bool stackUnavailable=false; // Khai báo site để lưu dữ liệu hoặc trạng thái của bước xử lý.
        try { // Thực hiện bước xử lý có bắt lỗi.
            string value=error.Data["window_enumeration_site"] as string; // Khai báo value để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(value=="root_find_and_materialize" || value=="control_type_filter" || value=="native_window_catalog")site=value; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            object position=error.Data["window_enumeration_index"]; // Khai báo position để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(site=="control_type_filter" && position is int && (int)position>=0)index=(int)position; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        } catch { /* Diagnostics must not replace the original exception. */ } // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
        try {stack=error.StackTrace;}catch {stackUnavailable=true;} // Thực hiện bước xử lý có bắt lỗi.
        return new {type=Short(error.GetType().FullName,256),message=Short(message), // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
            attempt,enum_site=site,element_index=index,helper_phase=Short(Phase,32), // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            hresult=error.HResult,hresult_hex="0x"+unchecked((uint)error.HResult).ToString("X8",CultureInfo.InvariantCulture), // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            stack=Short(stack,2048),message_truncated=message!=null && message.Length>200, // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            stack_truncated=stack!=null && stack.Length>2048,stack_unavailable=stackUnavailable}; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static bool IsCode(AutomationElement e,Dictionary<string,object> record) { // Hàm IsCode: thực hiện bước xử lý của helper Windows.
        try { // Thực hiện bước xử lý có bắt lỗi.
            int pid=e.Current.ProcessId;record["pid"]=pid; // Khai báo pid để lưu dữ liệu hoặc trạng thái của bước xử lý.
            string process=Process.GetProcessById(pid).ProcessName;record["process"]=Short(process,80); // Khai báo process để lưu dữ liệu hoặc trạng thái của bước xử lý.
            return process.Equals("Code",StringComparison.OrdinalIgnoreCase); // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
        } catch(Exception error) {record["process_lookup_error"]=ErrorMetadata(error);return false;} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Ghi metadata chẩn đoán có giới hạn khi không nhận diện được cửa sổ.
    static void RecordDiscoveryFailure(Exception error,Dictionary<string,object> metadata,Func<List<AutomationElement>> snapshotEnumerate=null) { // Hàm RecordDiscoveryFailure: thực hiện bước xử lý của helper Windows.
        metadata["failed_at"]=DateTime.UtcNow.ToString("o"); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        metadata["error"]=ErrorMetadata(error); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        metadata["assembly_mvid"]=typeof(VscodeSensorHelper).Module.ModuleVersionId.ToString(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        // A separate, failure-only snapshot; never used to select or replace a candidate.
        // The optional delegate isolates metadata checks without querying live UI.
        metadata["failure_snapshot_started_at"]=DateTime.UtcNow.ToString("o"); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        var snapshotWatch=Stopwatch.StartNew(); // Khai báo snapshotWatch để lưu dữ liệu hoặc trạng thái của bước xử lý.
        metadata["failure_snapshot_stage"]="enumerate_root_children"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        try { // Thực hiện bước xử lý có bắt lỗi.
            var all=snapshotEnumerate==null // Khai báo all để lưu dữ liệu hoặc trạng thái của bước xử lý.
                ? Find(AutomationElement.RootElement,Condition.TrueCondition,TreeScope.Children) // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
                : snapshotEnumerate(); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
            metadata["failure_snapshot_stage"]="collect_candidate_metadata"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            var types=new Dictionary<string,int>();var records=new List<object>();int omitted=0; // Khai báo types để lưu dữ liệu hoặc trạng thái của bước xử lý.
            foreach(var element in all) { // Duyệt từng phần tử để kiểm tra hoặc thu metadata.
                var record=new Dictionary<string,object>(); // Khai báo record để lưu dữ liệu hoặc trạng thái của bước xử lý.
                try { // Thực hiện bước xử lý có bắt lỗi.
                    string type=element.Current.ControlType.ProgrammaticName; // Khai báo type để lưu dữ liệu hoặc trạng thái của bước xử lý.
                    record["type"]=type;types[type]=types.ContainsKey(type)?types[type]+1:1; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                    if(IsCode(element,record)) { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                        record["name"]=Short(element.Current.Name,160); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                        record["hwnd"]=element.Current.NativeWindowHandle; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
                } catch(Exception snapshotError) {record["metadata_error"]=ErrorMetadata(snapshotError);} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
                if(records.Count<16)records.Add(record);else omitted++; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            metadata["failure_snapshot"]=new {at=DateTime.UtcNow.ToString("o"),root_children_count=all.Count,control_types=types,records,omitted, // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                timing="Fresh snapshot after failure; original selection counts are recorded separately."}; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            metadata["failure_snapshot_stage"]="completed"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        } catch(Exception snapshotError) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            string message=snapshotError.Message,details=null;bool detailsUnavailable=false; // Khai báo message để lưu dữ liệu hoặc trạng thái của bước xử lý.
            try {details=snapshotError.ToString();}catch {detailsUnavailable=true;} // Thực hiện bước xử lý có bắt lỗi.
            metadata["failure_snapshot_error"]=new { // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                type=Short(snapshotError.GetType().FullName,256),message=Short(message,512), // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                hresult=snapshotError.HResult,hresult_hex="0x"+unchecked((uint)snapshotError.HResult).ToString("X8",CultureInfo.InvariantCulture), // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                details=Short(details,2048),message_truncated=message!=null && message.Length>512, // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                details_truncated=details!=null && details.Length>2048,details_unavailable=detailsUnavailable // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } finally { // Luôn giải phóng tài nguyên khi kết thúc thao tác.
            snapshotWatch.Stop();metadata["failure_snapshot_finished_at"]=DateTime.UtcNow.ToString("o"); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            metadata["failure_snapshot_elapsed_ms"]=snapshotWatch.Elapsed.TotalMilliseconds; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        error.Data["discovery"]=metadata; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        // The runner currently keeps only error.Message, so retain diagnostics independently.
        try { // Thực hiện bước xử lý có bắt lỗi.
            string helper=System.Reflection.Assembly.GetExecutingAssembly().Location; // Khai báo helper để lưu dữ liệu hoặc trạng thái của bước xử lý.
            string folder=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(helper),"..","evidence","helper-window-failures")); // Khai báo folder để lưu dữ liệu hoặc trạng thái của bước xử lý.
            Directory.CreateDirectory(folder); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
            string file=Path.Combine(folder,DateTime.UtcNow.ToString("yyyyMMddTHHmmssfffZ")+"-"+Process.GetCurrentProcess().Id+"-"+Guid.NewGuid().ToString("N").Substring(0,8)+".json"); // Khai báo file để lưu dữ liệu hoặc trạng thái của bước xử lý.
            metadata["log_path"]=file; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            File.WriteAllText(file,Json.Serialize(metadata)+Environment.NewLine); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
        } catch(Exception logError) {metadata.Remove("log_path");metadata["log_error"]=ErrorMetadata(logError);} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    delegate bool WindowCallback(IntPtr window,IntPtr parameter); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
    [DllImport("user32.dll",SetLastError=true)] // Khai báo liên kết tới hàm Windows với đúng kiểu ký tự và mã lỗi.
    static extern bool EnumWindows(WindowCallback callback,IntPtr parameter); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
    [DllImport("user32.dll",EntryPoint="GetWindowTextW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)] // Khai báo liên kết tới hàm Windows với đúng kiểu ký tự và mã lỗi.
    static extern int GetWindowTextW(IntPtr window,StringBuilder text,int capacity); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
    [DllImport("user32.dll",SetLastError=true)] // Khai báo liên kết tới hàm Windows với đúng kiểu ký tự và mã lỗi.
    static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
    [DllImport("kernel32.dll",EntryPoint="SetLastError")] // Khai báo liên kết tới hàm Windows với đúng kiểu ký tự và mã lỗi.
    static extern void SetNativeLastError(uint error); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
    // Liệt kê HWND rồi xác minh tiến trình Code của cửa sổ firmware.
    static List<AutomationElement> NativeFirmwareWindows() { // Hàm NativeFirmwareWindows: thực hiện bước xử lý của helper Windows.
        var windows=new List<AutomationElement>();Exception failure=null; // Khai báo windows để lưu dữ liệu hoặc trạng thái của bước xử lý.
        WindowCallback callback=(window,parameter)=>{ // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            try { // Thực hiện bước xử lý có bắt lỗi.
                var title=new StringBuilder(4096);SetNativeLastError(0); // Khai báo title để lưu dữ liệu hoặc trạng thái của bước xử lý.
                int length=GetWindowTextW(window,title,title.Capacity),nativeError=Marshal.GetLastWin32Error(); // Khai báo length để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(length==0) { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                    if(nativeError!=0)throw new Win32Exception(nativeError); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                    return true; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
                } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
                // Reject truncated inventory data rather than hiding an ambiguous window.
                if(length>=title.Capacity-1)throw new Exception("Native window title inventory was truncated"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                if(!title.ToString().EndsWith(" - firmware - Visual Studio Code",StringComparison.Ordinal))return true; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                uint pid; // Khai báo pid để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(GetWindowThreadProcessId(window,out pid)==0 || pid==0)throw new Win32Exception(Marshal.GetLastWin32Error()); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                using(var process=Process.GetProcessById(checked((int)pid))) { // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                    if(!process.ProcessName.Equals("Code",StringComparison.OrdinalIgnoreCase))return true; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
                var element=AutomationElement.FromHandle(window); // Khai báo element để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(element==null)throw new Exception("Native firmware window could not be resolved by UI Automation"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                windows.Add(element);return true; // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
            } catch(Exception error) {failure=error;return false;} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
        }; // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        SetNativeLastError(0);bool completed=EnumWindows(callback,IntPtr.Zero);int code=Marshal.GetLastWin32Error(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        GC.KeepAlive(callback); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
        if(failure!=null)ExceptionDispatchInfo.Capture(failure).Throw(); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        if(!completed)throw new Win32Exception(code,"Native firmware window enumeration did not complete"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
        return windows; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static List<AutomationElement> WindowCandidates() { // Hàm WindowCandidates: thực hiện bước xử lý của helper Windows.
        try { // Thực hiện bước xử lý có bắt lỗi.
            return WindowCandidates(NativeFirmwareWindows,element=>element.Current.ControlType); // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
        } catch(Exception error) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            try {if((string)error.Data["window_enumeration_site"]=="root_find_and_materialize")error.Data["window_enumeration_site"]="native_window_catalog";}catch {} // Thực hiện bước xử lý có bắt lỗi.
            throw; // Dừng thao tác và phát lỗi khi không thể xác minh an toàn.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static List<AutomationElement> WindowCandidates(Func<List<AutomationElement>> find,Func<AutomationElement,ControlType> readType) { // Hàm WindowCandidates: thực hiện bước xử lý của helper Windows.
        // Delegates allow isolated log checks; production keeps the same UI reads.
        string site="root_find_and_materialize";int index=-1; // Khai báo site để lưu dữ liệu hoặc trạng thái của bước xử lý.
        try { // Thực hiện bước xử lý có bắt lỗi.
            var all=find();site="control_type_filter"; // Khai báo all để lưu dữ liệu hoặc trạng thái của bước xử lý.
            return all.Where(element=>{index++;return readType(element)==ControlType.Window;}).ToList(); // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
        } catch(Exception error) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            try {error.Data["window_enumeration_site"]=site;error.Data["window_enumeration_index"]=index;}catch {} // Thực hiện bước xử lý có bắt lỗi.
            throw; // Dừng thao tác và phát lỗi khi không thể xác minh an toàn.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static AutomationElement Window(string workspace) { // Hàm Window: tìm đúng cửa sổ VS Code theo workspace Local.
        return DiscoverWindow(workspace,WindowCandidates,true,"Win32.EnumWindows(FirmwareTitle,Code).Where(ControlType.Window)"); // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Chỉ chấp nhận đúng một cửa sổ firmware và đường dẫn workspace đã kiểm.
    static AutomationElement DiscoverWindow(string workspace,Func<List<AutomationElement>> enumerate,bool recordFailure=true,string source="UIAutomation.RootElement.Children(ControlType.Window)") { // Hàm DiscoverWindow: thực hiện bước xử lý của helper Windows.
        var records=new List<object>();int processPass=0,titlePass=0,lookupErrors=0,omitted=0; // Khai báo records để lưu dữ liệu hoặc trạng thái của bước xử lý.
        var metadata=new Dictionary<string,object>{{"schema",1},{"started_at",DateTime.UtcNow.ToString("o")}, // Khai báo metadata để lưu dữ liệu hoặc trạng thái của bước xử lý.
            {"helper",System.Reflection.Assembly.GetExecutingAssembly().Location},{"workspace",workspace}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"pid",Process.GetCurrentProcess().Id},{"session",Process.GetCurrentProcess().SessionId},{"is_64bit",Environment.Is64BitProcess}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"source",source},{"filters_complete",false},{"stage","enumerate"}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"validation_started_at",null},{"validation_finished_at",null},{"validation_elapsed_ms",null},{"validation_ok",null}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"timing_scope","Enumerate delegate only, including at most one retry for ElementNotAvailableException; validation is process/title/unique/workspace/visible checks. Later failure snapshot is separate."}}; // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
        try { // Thực hiện bước xử lý có bắt lỗi.
            metadata["enumeration_started_at"]=DateTime.UtcNow.ToString("o"); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            var enumerationWatch=Stopwatch.StartNew();List<AutomationElement> windows; // Khai báo enumerationWatch để lưu dữ liệu hoặc trạng thái của bước xử lý.
            metadata["enumeration_ok"]=false; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            try { // Thực hiện bước xử lý có bắt lỗi.
                metadata["enumeration_attempts"]=1; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                try { windows=enumerate(); } // Thực hiện bước xử lý có bắt lỗi.
                catch(ElementNotAvailableException error) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
                    // Retry only this enumeration, never validation or a UI write.
                    // A second failure propagates; no sleep or fallback candidates.
                    metadata["enumeration_retry_error"]=EnumerationErrorMetadata(error,1); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                    metadata["enumeration_attempts"]=2; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                    windows=enumerate(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
                metadata["enumeration_ok"]=true; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            finally {enumerationWatch.Stop();metadata["enumeration_finished_at"]=DateTime.UtcNow.ToString("o");metadata["enumeration_elapsed_ms"]=enumerationWatch.Elapsed.TotalMilliseconds;} // Luôn giải phóng tài nguyên khi kết thúc thao tác.
            metadata["window_type_count"]=windows.Count; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            metadata["validation_started_at"]=DateTime.UtcNow.ToString("o");metadata["validation_ok"]=false; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            var validationWatch=Stopwatch.StartNew(); // Khai báo validationWatch để lưu dữ liệu hoặc trạng thái của bước xử lý.
            try { // Thực hiện bước xử lý có bắt lỗi.
            metadata["stage"]="process_and_title_filter"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            var matches=windows.Where(element=>{ // Khai báo matches để lưu dữ liệu hoặc trạng thái của bước xử lý.
                var record=new Dictionary<string,object>(); // Khai báo record để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(records.Count<16)records.Add(record);else omitted++; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                bool code=IsCode(element,record); // Khai báo code để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(record.ContainsKey("process_lookup_error"))lookupErrors++; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                record["process_pass"]=code; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                if(!code){record["rejected_at"]="process";return false;} // Trả kết quả không hợp lệ khi điều kiện yêu cầu không đạt.
                processPass++; // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
                string name=element.Current.Name;record["name"]=Short(name,160); // Khai báo name để lưu dữ liệu hoặc trạng thái của bước xử lý.
                bool title=name.EndsWith(" - firmware - Visual Studio Code",StringComparison.Ordinal); // Khai báo title để lưu dữ liệu hoặc trạng thái của bước xử lý.
                record["title_pass"]=title; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                if(title)titlePass++;else record["rejected_at"]="title"; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                return title; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
            }).ToList(); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
            metadata["filters_complete"]=true;metadata["stage"]="unique_window"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            string expected=Path.Combine(workspace,"wokwi.toml");metadata["expected_path"]=expected; // Khai báo expected để lưu dữ liệu hoặc trạng thái của bước xử lý.
            var expectedPath=new PropertyCondition(AutomationElement.NameProperty,expected,PropertyConditionFlags.IgnoreCase); // Khai báo expectedPath để lưu dữ liệu hoặc trạng thái của bước xử lý.
            var localWindows=matches.Where(element=> // Khai báo localWindows để lưu dữ liệu hoặc trạng thái của bước xử lý.
                element.Current.Name.EndsWith(" - IoT-CNC Local - firmware - Visual Studio Code",StringComparison.Ordinal) && // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
                Find(element,expectedPath,TreeScope.Descendants).Count>0).ToList(); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
            if(localWindows.Count>0)matches=localWindows; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            if(matches.Count!=1)throw new Exception("Expected exactly one firmware VS Code window; found "+matches.Count); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
            var window=matches[0]; // Khai báo window để lưu dữ liệu hoặc trạng thái của bước xử lý.
            metadata["stage"]="workspace"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            var paths=Find(window,expectedPath,TreeScope.Descendants); // Khai báo paths để lưu dữ liệu hoặc trạng thái của bước xử lý.
            metadata["workspace_path_matches"]=paths.Count; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            if(paths.Count==0)throw new Exception("Workspace path could not be verified in the editor accessibility tree"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
            metadata["stage"]="visible"; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            if(!Visible(window))throw new Exception("Target VS Code window is unavailable"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
            metadata["validation_ok"]=true; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            return window; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
            } finally {validationWatch.Stop();metadata["validation_finished_at"]=DateTime.UtcNow.ToString("o");metadata["validation_elapsed_ms"]=validationWatch.Elapsed.TotalMilliseconds;} // Luôn giải phóng tài nguyên khi kết thúc thao tác.
        } catch(Exception error) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            if((string)metadata["stage"]=="enumerate")metadata["enumeration_error"]=EnumerationErrorMetadata(error,Convert.ToInt32(metadata["enumeration_attempts"])); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            metadata["process_pass"]=processPass;metadata["title_pass"]=titlePass;metadata["process_lookup_errors"]=lookupErrors; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            metadata["filter_records"]=records;metadata["filter_records_omitted"]=omitted; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            if(recordFailure)RecordDiscoveryFailure(error,metadata); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            else {metadata["failed_at"]=DateTime.UtcNow.ToString("o");metadata["error"]=ErrorMetadata(error);error.Data["discovery"]=metadata;} // Xử lý nhánh thay thế khi điều kiện trước không đạt.
            throw; // Dừng thao tác và phát lỗi khi không thể xác minh an toàn.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static Dictionary<string,object> DiscoveryQuery(string workspace,Func<List<AutomationElement>> enumerate,string source) { // Hàm DiscoveryQuery: thực hiện bước xử lý của helper Windows.
        var result=new Dictionary<string,object>{{"source",source},{"enumeration_started_at",DateTime.UtcNow.ToString("o")}}; // Khai báo result để lưu dữ liệu hoặc trạng thái của bước xử lý.
        var watch=Stopwatch.StartNew();List<AutomationElement> candidates=null; // Khai báo watch để lưu dữ liệu hoặc trạng thái của bước xử lý.
        try {candidates=enumerate();} // Thực hiện bước xử lý có bắt lỗi.
        catch(Exception error) {result["enumeration_error"]=ErrorMetadata(error);} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
        finally {watch.Stop();result["enumeration_finished_at"]=DateTime.UtcNow.ToString("o");result["enumeration_elapsed_ms"]=watch.Elapsed.TotalMilliseconds;} // Luôn giải phóng tài nguyên khi kết thúc thao tác.
        if(candidates==null){result["validation_ok"]=false;return result;} // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        result["candidate_count"]=candidates.Count; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        result["validation_started_at"]=DateTime.UtcNow.ToString("o"); // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        try { // Thực hiện bước xử lý có bắt lỗi.
            // Reuse exact process/title/unique/workspace/visible checks. Suppress
            // the failure-only extra root query so this mode compares only A/B.
            var window=DiscoverWindow(workspace,()=>candidates,false,source); // Khai báo window để lưu dữ liệu hoặc trạng thái của bước xử lý.
            result["selected"]=new {pid=window.Current.ProcessId,hwnd=window.Current.NativeWindowHandle,name=Short(window.Current.Name,160), // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
                expected_workspace_file=Path.Combine(workspace,"wokwi.toml"),unique=true,workspace_verified=true}; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            result["validation_ok"]=true; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        } catch(Exception error) { // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            result["validation_ok"]=false;result["validation_error"]=ErrorMetadata(error); // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
            if(error.Data.Contains("discovery"))result["discovery"]=error.Data["discovery"]; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        } finally {result["validation_finished_at"]=DateTime.UtcNow.ToString("o");} // Luôn giải phóng tài nguyên khi kết thúc thao tác.
        // Property reads happen after enumeration/validation, not atomically at
        // query time. Label their interval instead of implying a frozen tree.
        result["candidate_metadata_started_at"]=DateTime.UtcNow.ToString("o"); // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        var records=new List<object>(); // Khai báo records để lưu dữ liệu hoặc trạng thái của bước xử lý.
        foreach(var element in candidates) { // Duyệt từng phần tử để kiểm tra hoặc thu metadata.
            var record=new Dictionary<string,object>(); // Khai báo record để lưu dữ liệu hoặc trạng thái của bước xử lý.
            try { // Thực hiện bước xử lý có bắt lỗi.
                record["type"]=element.Current.ControlType.ProgrammaticName; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                if(IsCode(element,record)){record["name"]=Short(element.Current.Name,160);record["hwnd"]=element.Current.NativeWindowHandle;} // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            } catch(Exception error) {record["metadata_error"]=ErrorMetadata(error);} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
            records.Add(record); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
        } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        result["candidate_records"]=records; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        result["candidate_metadata_finished_at"]=DateTime.UtcNow.ToString("o");return result; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static Dictionary<string,object> CompareDiscovery(string workspace) { // Hàm CompareDiscovery: so sánh hai cách tìm phần tử trước khi cho phép thao tác.
        var result=new Dictionary<string,object>{{"mode","discovery-compare"},{"workspace",workspace},{"started_at",DateTime.UtcNow.ToString("o")}, // Khai báo result để lưu dữ liệu hoặc trạng thái của bước xử lý.
            {"pid",Process.GetCurrentProcess().Id},{"session",Process.GetCurrentProcess().SessionId},{"is_64bit",Environment.Is64BitProcess}, // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
            {"assembly_mvid",typeof(VscodeSensorHelper).Module.ModuleVersionId.ToString()},{"simulator_checked",false},{"ui_write_attempted",false}}; // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
        var typed=DiscoveryQuery(workspace,()=>Find(AutomationElement.RootElement,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Window),TreeScope.Children),"UIAutomation.RootElement.Children(ControlType.Window)"); // Khai báo typed để lưu dữ liệu hoặc trạng thái của bước xử lý.
        var all=DiscoveryQuery(workspace,WindowCandidates,"Win32.EnumWindows(FirmwareTitle,Code).Where(ControlType.Window)"); // Khai báo all để lưu dữ liệu hoặc trạng thái của bước xử lý.
        result["queries"]=new[]{typed,all};result["both_valid"]=(bool)typed["validation_ok"]&&(bool)all["validation_ok"]; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
        result["finished_at"]=DateTime.UtcNow.ToString("o");return result; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static Dictionary<string,object> Failure(Exception error) { // Hàm Failure: tạo kết quả thất bại có pha xử lý và dấu đã ghi hay chưa.
        var result=new Dictionary<string,object>{{"ok",false},{"error",error.Message},{"write_applied",WriteApplied}, // Khai báo result để lưu dữ liệu hoặc trạng thái của bước xử lý.
            {"phase",Phase},{"exception",error.GetType().FullName},{"details",error.ToString()}}; // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
        if(error.Data.Contains("discovery"))result["discovery"]=error.Data["discovery"]; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        if(error.Data.Contains("serial_guard_failure"))result["serial_guard_failure"]=error.Data["serial_guard_failure"]; // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
        return result; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Sơ đồ phải có đúng một cảm biến DS18B20 mang id ds1.
    static void VerifyDiagram(string workspace) { // Hàm VerifyDiagram: kiểm cấu hình máy và cảm biến ds1 của workspace.
        var diagram=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(workspace,"diagram.json"))); // Giải mã dữ liệu JSON để kiểm các trường xác nhận.
        var parts=(System.Collections.IEnumerable)diagram["parts"]; // Khai báo parts để lưu dữ liệu hoặc trạng thái của bước xử lý.
        var sensors=new List<Dictionary<string,object>>(); // Khai báo sensors để lưu dữ liệu hoặc trạng thái của bước xử lý.
        foreach(Dictionary<string,object> part in parts)if((string)part["type"]=="wokwi-ds18b20")sensors.Add(part); // Duyệt từng phần tử để kiểm tra hoặc thu metadata.
        if(sensors.Count!=1 || (string)sensors[0]["id"]!="ds1")throw new Exception("Expected exactly one DS18B20 with id ds1 in the verified diagram"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Mô phỏng nhúng phải hiển thị duy nhất và đang chạy.
    static AutomationElement Simulator(AutomationElement window) { // Hàm Simulator: xác minh đúng vùng Wokwi đang chạy trong cửa sổ đã chọn.
        var docs=Find(window,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document),TreeScope.Descendants) // Khai báo docs để lưu dữ liệu hoặc trạng thái của bước xử lý.
            .Where(e=>e.Current.Name=="Wokwi - World's most advanced ESP32 Simulator" && Visible(e)).ToList(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        if(docs.Count!=1)throw new Exception("Expected exactly one visible embedded Wokwi simulator; found "+docs.Count); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
        var stops=Find(docs[0],new PropertyCondition(AutomationElement.NameProperty,"Stop the simulation"),TreeScope.Descendants).Where(Visible).ToList(); // Khai báo stops để lưu dữ liệu hoặc trạng thái của bước xử lý.
        if(stops.Count!=1)throw new Exception("The matched simulator is not running"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
        return docs[0]; // Trả kết quả cho hàm gọi và kết thúc bước xử lý hiện tại.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    static Exception SerialGuardRejection(string message,Dictionary<string,object> g,string expectedBoot,string expectedPermit,long now,long received,string site,string stage) { // Hàm SerialGuardRejection: thực hiện bước xử lý của helper Windows.
        var error=new Exception(message); // Khai báo error để lưu dữ liệu hoặc trạng thái của bước xử lý.
        // Failure-only: reuse the exact parsed snapshot/clock from the rejected
        // check. Never reread the file or sample a later clock for diagnostics.
        var data=new Dictionary<string,object>{{"schema",1},{"stage",stage},{"check_site",site}, // Khai báo data để lưu dữ liệu hoặc trạng thái của bước xử lý.
            {"now_ms",now},{"received_at_ms",received},{"age_ms",now-received},{"write_applied",WriteApplied}}; // Đặt trường metadata mô tả phần tử, phiên hoặc kết quả thao tác.
        var failed=new List<string>();data["failed_predicates"]=failed; // Khai báo failed để lưu dữ liệu hoặc trạng thái của bước xử lý.
        try { // Thực hiện bước xử lý có bắt lỗi.
            bool connected=(bool)g["connected"];data["connected"]=connected; // Khai báo connected để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(!connected)failed.Add("disconnected"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            string boot=(string)g["boot"];data["observed_boot"]=Short(boot,64);data["expected_boot"]=Short(expectedBoot,64); // Khai báo boot để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(boot!=expectedBoot)failed.Add("boot_mismatch"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            long seq=Convert.ToInt64(g["seq"]);data["seq"]=seq; // Khai báo seq để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(seq<1)failed.Add("seq_below_one"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            if(now<received)failed.Add("timestamp_in_future"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            if(now-received>2000)failed.Add("serial_age_exceeded"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            // The serial branch precedes permit evaluation in the actual guard.
            data["permit_required"]=expectedPermit!=null; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
            if(stage=="permit" && expectedPermit!=null) { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                bool present=g.ContainsKey("permit_id"),matches=present&&(string)g["permit_id"]==expectedPermit; // Khai báo present để lưu dữ liệu hoặc trạng thái của bước xử lý.
                bool allowedPresent=g.ContainsKey("allowed"); // Khai báo allowedPresent để lưu dữ liệu hoặc trạng thái của bước xử lý.
                data["permit_present"]=present;data["permit_matches"]=matches;data["allowed_present"]=allowedPresent; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
                if(!present)failed.Add("permit_missing");else if(!matches)failed.Add("permit_mismatch"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                if(!allowedPresent)failed.Add("allowed_missing"); // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                else {bool allowed=(bool)g["allowed"];data["allowed"]=allowed;if(!allowed)failed.Add("permit_not_allowed");} // Xử lý nhánh thay thế khi điều kiện trước không đạt.
            } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
        } catch(Exception metadataError) {data["metadata_error"]=metadataError.GetType().FullName;} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
        error.Data["serial_guard_failure"]=data;return error; // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    // Mỗi lần ghi cần Serial mới, cùng Boot và permit còn hiệu lực.
    static void VerifySerialGuard(string file,string expectedBoot,string expectedPermit,string site) { // Hàm VerifySerialGuard: đối chiếu Serial, Boot và giấy phép cầu nối trước khi ghi nhiệt.
        string text; // Khai báo text để lưu dữ liệu hoặc trạng thái của bước xử lý.
        // Cho phép đổi tên nguyên tử guard trong lúc helper đang đọc.
        using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        using(var reader=new StreamReader(stream))text=reader.ReadToEnd(); // Cập nhật biến hoặc trường dữ liệu dùng cho xác minh và xử lý phiên.
        var g=Json.Deserialize<Dictionary<string,object>>(text); // Giải mã dữ liệu JSON để kiểm các trường xác nhận.
        long now=(DateTime.UtcNow.Ticks-621355968000000000L)/10000; // Khai báo now để lưu dữ liệu hoặc trạng thái của bước xử lý.
        long received=Convert.ToInt64(g["received_at_ms"]); // Khai báo received để lưu dữ liệu hoặc trạng thái của bước xử lý.
        // Từ chối ghi nếu mất Serial, sai Boot/seq hoặc dữ liệu quá 2 giây.
        if(!(bool)g["connected"] || (string)g["boot"]!=expectedBoot || Convert.ToInt64(g["seq"])<1 || now<received || now-received>2000) // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            throw SerialGuardRejection("Fresh matching Serial guard is unavailable; no further UI writes",g,expectedBoot,expectedPermit,now,received,site,"serial"); // Dừng thao tác và phát lỗi khi không thể xác minh an toàn.
        // Từ chối nếu permit mất, sai mã hoặc bị thu hồi.
        if(expectedPermit!=null && (!g.ContainsKey("permit_id") || (string)g["permit_id"]!=expectedPermit || !g.ContainsKey("allowed") || !(bool)g["allowed"])) // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
            throw SerialGuardRejection("Bridge write permit cancelled; no further UI writes",g,expectedBoot,expectedPermit,now,received,site,"permit"); // Dừng thao tác và phát lỗi khi không thể xác minh an toàn.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
    [MTAThread] // Đặt thuộc tính kiểu dữ liệu hoặc khai báo interop cho Windows.
    // Ba thao tác: discovery-compare, inspect chỉ đọc và set có guard.
    static int Main(string[] args) { // Hàm Main: đọc tham số, xác minh phiên và thực hiện inspect hoặc set nhiệt.
        try { // Thực hiện bước xử lý có bắt lỗi.
            if(args.Length<2 || (args[0]!="inspect" && args[0]!="set" && args[0]!="discovery-compare"))throw new Exception("Usage: helper inspect|set|discovery-compare <workspace> [target]"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
            var workspace=Path.GetFullPath(args[1]);Phase="diagram";VerifyDiagram(workspace); // Khai báo workspace để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(args[0]=="discovery-compare") { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                if(args.Length!=2)throw new Exception("Discovery comparison accepts workspace only"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                var comparison=CompareDiscovery(workspace);Console.WriteLine(Json.Serialize(comparison));return (bool)comparison["both_valid"]?0:1; // Xuất metadata JSON và mã kết quả về tiến trình cầu nối.
            } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            Phase="window";var window=Window(workspace);Phase="simulator";var sim=Simulator(window); // Ghi pha xử lý hiện tại để xác định vị trí nếu xảy ra lỗi.
            Phase="controls"; // Ghi pha xử lý hiện tại để xác định vị trí nếu xảy ra lỗi.
            var all=Find(sim,new OrCondition( // Khai báo all để lưu dữ liệu hoặc trạng thái của bước xử lý.
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Slider), // Tạo điều kiện tìm phần tử theo thuộc tính đã xác định.
                new PropertyCondition(AutomationElement.NameProperty,"DS18B20"), // Tạo điều kiện tìm phần tử theo thuộc tính đã xác định.
                new PropertyCondition(AutomationElement.NameProperty,"DALLAS DS18B20 TEMPERATURE SENSOR")),TreeScope.Descendants); // Tạo điều kiện tìm phần tử theo thuộc tính đã xác định.
            var candidates=all.Where(e=>Visible(e) && (e.Current.Name.IndexOf("DS18",StringComparison.OrdinalIgnoreCase)>=0 || e.Current.ControlType==ControlType.Slider)).ToList(); // Khai báo candidates để lưu dữ liệu hoặc trạng thái của bước xử lý.
            var result=new Dictionary<string,object>{{"ok",true},{"workspace",workspace},{"window",window.Current.Name},{"hwnd",window.Current.NativeWindowHandle},{"part_id","ds1"},{"candidates",candidates.Select(Describe).ToArray()}}; // Khai báo result để lưu dữ liệu hoặc trạng thái của bước xử lý.
            var headers=all.Where(e=>Visible(e) && e.Current.Name=="DALLAS DS18B20 TEMPERATURE SENSOR").ToList(); // Khai báo headers để lưu dữ liệu hoặc trạng thái của bước xử lý.
            var sliders=all.Where(e=>Visible(e) && e.Current.ControlType==ControlType.Slider).ToList(); // Khai báo sliders để lưu dữ liệu hoặc trạng thái của bước xử lý.
            if(args[0]=="set" && (headers.Count!=1||sliders.Count!=1))throw new Exception("DS18B20 popup/range is closed or ambiguous; no write performed"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
            if(headers.Count==1 && sliders.Count==1) { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                object pattern;if(!sliders[0].TryGetCurrentPattern(RangeValuePattern.Pattern,out pattern))throw new Exception("Slider does not support native RangeValuePattern"); // Khai báo pattern để lưu dữ liệu hoặc trạng thái của bước xử lý.
                var range=(RangeValuePattern)pattern; // Khai báo range để lưu dữ liệu hoặc trạng thái của bước xử lý.
                if(range.Current.Minimum!=-55 || range.Current.Maximum!=125 || range.Current.IsReadOnly)throw new Exception("Unrecognized or read-only DS18B20 range"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                result["before"]=range.Current.Value;result["minimum"]=range.Current.Minimum;result["maximum"]=range.Current.Maximum; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
                if(args[0]=="set") { // Kiểm điều kiện trước khi xử lý nhánh tiếp theo.
                    if(args.Length!=5 && args.Length!=6)throw new Exception("Set requires target, live Serial guard path, expected Boot and optional bridge permit"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                    string permit=args.Length==6?args[5]:null; // Khai báo permit để lưu dữ liệu hoặc trạng thái của bước xử lý.
                    double target=double.Parse(args[2],CultureInfo.InvariantCulture); // Khai báo target để lưu dữ liệu hoặc trạng thái của bước xử lý.
                    if(double.IsNaN(target)||double.IsInfinity(target)||target<-55||target>125)throw new Exception("Target outside DS18B20 range"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                    // Resolve and validate again immediately before the only UI write.
                    if(Window(workspace).Current.NativeWindowHandle!=window.Current.NativeWindowHandle)throw new Exception("Window identity changed"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                    Simulator(window); // Tiếp tục truyền tham số, đối chiếu điều kiện hoặc thực hiện bước xử lý hiện tại.
                    VerifySerialGuard(args[3],args[4],permit,"before_set_value"); // Kiểm Serial, Boot và quyền cầu nối ngay tại thời điểm thao tác.
                    WriteApplied=true;result["applied_at_ms"]=(DateTime.UtcNow.Ticks-621355968000000000L)/10000; // Ghi nhận thao tác cập nhật thanh nhiệt đã được bắt đầu.
                    // Đổi nhiệt độ tại thanh ds1 đã được xác minh; không ghi trực tiếp telemetry.
                    range.SetValue(target); // Đặt nhiệt độ bằng RangeValuePattern của đúng thanh ds1 đã xác minh.
                    // Chromium acknowledges the accessibility action asynchronously.
                    // Observe the public range until confirmed, with a bounded wait.
                    // Chờ UI xác nhận nhiệt mới tối đa một giây, vẫn kiểm guard trong lúc chờ.
                    var acknowledgement=Stopwatch.StartNew(); // Khai báo acknowledgement để lưu dữ liệu hoặc trạng thái của bước xử lý.
                    while(Math.Abs(range.Current.Value-target)>0.11 && acknowledgement.ElapsedMilliseconds<1000) { // Lặp bước kiểm tra trong giới hạn thời gian hoặc số lần cho phép.
                        VerifySerialGuard(args[3],args[4],permit,"await_set_value_ack");Thread.Sleep(50); // Kiểm Serial, Boot và quyền cầu nối ngay tại thời điểm thao tác.
                    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
                    result["target"]=target;result["after"]=range.Current.Value; // Ghi giá trị xác nhận hoặc metadata vào kết quả trả về.
                    VerifySerialGuard(args[3],args[4],permit,"after_set_value_ack"); // Kiểm Serial, Boot và quyền cầu nối ngay tại thời điểm thao tác.
                    if(Math.Abs(range.Current.Value-target)>0.11)throw new Exception("Native slider did not confirm target"); // Từ chối thao tác khi điều kiện dữ liệu, phạm vi hoặc phiên không hợp lệ.
                } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
            Console.WriteLine(Json.Serialize(result));return 0; // Xuất metadata JSON và mã kết quả về tiến trình cầu nối.
        } catch(Exception e) {Console.WriteLine(Json.Serialize(Failure(e)));return 1;} // Bắt lỗi và trả kết quả có giới hạn thay vì bỏ qua kiểm chứng phiên.
    } // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
} // Kết thúc khối xử lý hoặc cấu trúc dữ liệu.
