// Standalone project helper. No Codex/Sky, browser, MQTT or simulator internals.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.ComponentModel;
using System.Runtime.ExceptionServices;
using System.Runtime.InteropServices;
using System.Text;

// Helper Windows xác minh đúng Wokwi rồi đọc/ghi thanh nhiệt ds1 qua UI Automation.
class VscodeSensorHelper {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static string Phase="initial";
    static bool WriteApplied=false;
    // Lấy phần tử giao diện phù hợp trong phạm vi được chỉ định.
    static List<AutomationElement> Find(AutomationElement parent, Condition condition, TreeScope scope) {
        return parent.FindAll(scope, condition).Cast<AutomationElement>().ToList();
    }
    static bool Visible(AutomationElement e) {
        try { return !e.Current.IsOffscreen && e.Current.IsEnabled; }
        catch(ElementNotAvailableException) { return false; }
    }
    static Dictionary<string, object> Describe(AutomationElement e) {
        object p;
        var d = new Dictionary<string, object> {
            {"name",e.Current.Name}, {"automation_id",e.Current.AutomationId},
            {"type",e.Current.ControlType.ProgrammaticName}, {"visible",!e.Current.IsOffscreen},
            {"range_pattern",e.TryGetCurrentPattern(RangeValuePattern.Pattern,out p)}
        };
        return d;
    }
    static string Short(string value,int limit=200) {
        return value!=null && value.Length>limit?value.Substring(0,limit):value;
    }
    static object ErrorMetadata(Exception error) {
        return new {type=error.GetType().FullName,message=Short(error.Message)};
    }
    static object EnumerationErrorMetadata(Exception error,int attempt) {
        string site="unknown",stack=null,message=error.Message;int? index=null;bool stackUnavailable=false;
        try {
            string value=error.Data["window_enumeration_site"] as string;
            if(value=="root_find_and_materialize" || value=="control_type_filter" || value=="native_window_catalog")site=value;
            object position=error.Data["window_enumeration_index"];
            if(site=="control_type_filter" && position is int && (int)position>=0)index=(int)position;
        } catch { /* Diagnostics must not replace the original exception. */ }
        try {stack=error.StackTrace;}catch {stackUnavailable=true;}
        return new {type=Short(error.GetType().FullName,256),message=Short(message),
            attempt,enum_site=site,element_index=index,helper_phase=Short(Phase,32),
            hresult=error.HResult,hresult_hex="0x"+unchecked((uint)error.HResult).ToString("X8",CultureInfo.InvariantCulture),
            stack=Short(stack,2048),message_truncated=message!=null && message.Length>200,
            stack_truncated=stack!=null && stack.Length>2048,stack_unavailable=stackUnavailable};
    }
    static bool IsCode(AutomationElement e,Dictionary<string,object> record) {
        try {
            int pid=e.Current.ProcessId;record["pid"]=pid;
            string process=Process.GetProcessById(pid).ProcessName;record["process"]=Short(process,80);
            return process.Equals("Code",StringComparison.OrdinalIgnoreCase);
        } catch(Exception error) {record["process_lookup_error"]=ErrorMetadata(error);return false;}
    }
    // Ghi metadata chẩn đoán có giới hạn khi không nhận diện được cửa sổ.
    static void RecordDiscoveryFailure(Exception error,Dictionary<string,object> metadata,Func<List<AutomationElement>> snapshotEnumerate=null) {
        metadata["failed_at"]=DateTime.UtcNow.ToString("o");
        metadata["error"]=ErrorMetadata(error);
        metadata["assembly_mvid"]=typeof(VscodeSensorHelper).Module.ModuleVersionId.ToString();
        // A separate, failure-only snapshot; never used to select or replace a candidate.
        // The optional delegate isolates metadata checks without querying live UI.
        metadata["failure_snapshot_started_at"]=DateTime.UtcNow.ToString("o");
        var snapshotWatch=Stopwatch.StartNew();
        metadata["failure_snapshot_stage"]="enumerate_root_children";
        try {
            var all=snapshotEnumerate==null
                ? Find(AutomationElement.RootElement,Condition.TrueCondition,TreeScope.Children)
                : snapshotEnumerate();
            metadata["failure_snapshot_stage"]="collect_candidate_metadata";
            var types=new Dictionary<string,int>();var records=new List<object>();int omitted=0;
            foreach(var element in all) {
                var record=new Dictionary<string,object>();
                try {
                    string type=element.Current.ControlType.ProgrammaticName;
                    record["type"]=type;types[type]=types.ContainsKey(type)?types[type]+1:1;
                    if(IsCode(element,record)) {
                        record["name"]=Short(element.Current.Name,160);
                        record["hwnd"]=element.Current.NativeWindowHandle;
                    }
                } catch(Exception snapshotError) {record["metadata_error"]=ErrorMetadata(snapshotError);}
                if(records.Count<16)records.Add(record);else omitted++;
            }
            metadata["failure_snapshot"]=new {at=DateTime.UtcNow.ToString("o"),root_children_count=all.Count,control_types=types,records,omitted,
                timing="Fresh snapshot after failure; original selection counts are recorded separately."};
            metadata["failure_snapshot_stage"]="completed";
        } catch(Exception snapshotError) {
            string message=snapshotError.Message,details=null;bool detailsUnavailable=false;
            try {details=snapshotError.ToString();}catch {detailsUnavailable=true;}
            metadata["failure_snapshot_error"]=new {
                type=Short(snapshotError.GetType().FullName,256),message=Short(message,512),
                hresult=snapshotError.HResult,hresult_hex="0x"+unchecked((uint)snapshotError.HResult).ToString("X8",CultureInfo.InvariantCulture),
                details=Short(details,2048),message_truncated=message!=null && message.Length>512,
                details_truncated=details!=null && details.Length>2048,details_unavailable=detailsUnavailable
            };
        } finally {
            snapshotWatch.Stop();metadata["failure_snapshot_finished_at"]=DateTime.UtcNow.ToString("o");
            metadata["failure_snapshot_elapsed_ms"]=snapshotWatch.Elapsed.TotalMilliseconds;
        }
        error.Data["discovery"]=metadata;
        // The runner currently keeps only error.Message, so retain diagnostics independently.
        try {
            string helper=System.Reflection.Assembly.GetExecutingAssembly().Location;
            string folder=Path.GetFullPath(Path.Combine(Path.GetDirectoryName(helper),"..","evidence","helper-window-failures"));
            Directory.CreateDirectory(folder);
            string file=Path.Combine(folder,DateTime.UtcNow.ToString("yyyyMMddTHHmmssfffZ")+"-"+Process.GetCurrentProcess().Id+"-"+Guid.NewGuid().ToString("N").Substring(0,8)+".json");
            metadata["log_path"]=file;
            File.WriteAllText(file,Json.Serialize(metadata)+Environment.NewLine);
        } catch(Exception logError) {metadata.Remove("log_path");metadata["log_error"]=ErrorMetadata(logError);}
    }
    delegate bool WindowCallback(IntPtr window,IntPtr parameter);
    [DllImport("user32.dll",SetLastError=true)]
    static extern bool EnumWindows(WindowCallback callback,IntPtr parameter);
    [DllImport("user32.dll",EntryPoint="GetWindowTextW",CharSet=CharSet.Unicode,ExactSpelling=true,SetLastError=true)]
    static extern int GetWindowTextW(IntPtr window,StringBuilder text,int capacity);
    [DllImport("user32.dll",SetLastError=true)]
    static extern uint GetWindowThreadProcessId(IntPtr window,out uint processId);
    [DllImport("kernel32.dll",EntryPoint="SetLastError")]
    static extern void SetNativeLastError(uint error);
    // Liệt kê HWND rồi xác minh tiến trình Code của cửa sổ firmware.
    static List<AutomationElement> NativeFirmwareWindows() {
        var windows=new List<AutomationElement>();Exception failure=null;
        WindowCallback callback=(window,parameter)=>{
            try {
                var title=new StringBuilder(4096);SetNativeLastError(0);
                int length=GetWindowTextW(window,title,title.Capacity),nativeError=Marshal.GetLastWin32Error();
                if(length==0) {
                    if(nativeError!=0)throw new Win32Exception(nativeError);
                    return true;
                }
                // Reject truncated inventory data rather than hiding an ambiguous window.
                if(length>=title.Capacity-1)throw new Exception("Native window title inventory was truncated");
                if(!title.ToString().EndsWith(" - firmware - Visual Studio Code",StringComparison.Ordinal))return true;
                uint pid;
                if(GetWindowThreadProcessId(window,out pid)==0 || pid==0)throw new Win32Exception(Marshal.GetLastWin32Error());
                using(var process=Process.GetProcessById(checked((int)pid))) {
                    if(!process.ProcessName.Equals("Code",StringComparison.OrdinalIgnoreCase))return true;
                }
                var element=AutomationElement.FromHandle(window);
                if(element==null)throw new Exception("Native firmware window could not be resolved by UI Automation");
                windows.Add(element);return true;
            } catch(Exception error) {failure=error;return false;}
        };
        SetNativeLastError(0);bool completed=EnumWindows(callback,IntPtr.Zero);int code=Marshal.GetLastWin32Error();
        GC.KeepAlive(callback);
        if(failure!=null)ExceptionDispatchInfo.Capture(failure).Throw();
        if(!completed)throw new Win32Exception(code,"Native firmware window enumeration did not complete");
        return windows;
    }
    static List<AutomationElement> WindowCandidates() {
        try {
            return WindowCandidates(NativeFirmwareWindows,element=>element.Current.ControlType);
        } catch(Exception error) {
            try {if((string)error.Data["window_enumeration_site"]=="root_find_and_materialize")error.Data["window_enumeration_site"]="native_window_catalog";}catch {}
            throw;
        }
    }
    static List<AutomationElement> WindowCandidates(Func<List<AutomationElement>> find,Func<AutomationElement,ControlType> readType) {
        // Delegates allow isolated log checks; production keeps the same UI reads.
        string site="root_find_and_materialize";int index=-1;
        try {
            var all=find();site="control_type_filter";
            return all.Where(element=>{index++;return readType(element)==ControlType.Window;}).ToList();
        } catch(Exception error) {
            try {error.Data["window_enumeration_site"]=site;error.Data["window_enumeration_index"]=index;}catch {}
            throw;
        }
    }
    static AutomationElement Window(string workspace) {
        return DiscoverWindow(workspace,WindowCandidates,true,"Win32.EnumWindows(FirmwareTitle,Code).Where(ControlType.Window)");
    }
    // Chỉ chấp nhận đúng một cửa sổ firmware và đường dẫn workspace đã kiểm.
    static AutomationElement DiscoverWindow(string workspace,Func<List<AutomationElement>> enumerate,bool recordFailure=true,string source="UIAutomation.RootElement.Children(ControlType.Window)") {
        var records=new List<object>();int processPass=0,titlePass=0,lookupErrors=0,omitted=0;
        var metadata=new Dictionary<string,object>{{"schema",1},{"started_at",DateTime.UtcNow.ToString("o")},
            {"helper",System.Reflection.Assembly.GetExecutingAssembly().Location},{"workspace",workspace},
            {"pid",Process.GetCurrentProcess().Id},{"session",Process.GetCurrentProcess().SessionId},{"is_64bit",Environment.Is64BitProcess},
            {"source",source},{"filters_complete",false},{"stage","enumerate"},
            {"validation_started_at",null},{"validation_finished_at",null},{"validation_elapsed_ms",null},{"validation_ok",null},
            {"timing_scope","Enumerate delegate only, including at most one retry for ElementNotAvailableException; validation is process/title/unique/workspace/visible checks. Later failure snapshot is separate."}};
        try {
            metadata["enumeration_started_at"]=DateTime.UtcNow.ToString("o");
            var enumerationWatch=Stopwatch.StartNew();List<AutomationElement> windows;
            metadata["enumeration_ok"]=false;
            try {
                metadata["enumeration_attempts"]=1;
                try { windows=enumerate(); }
                catch(ElementNotAvailableException error) {
                    // Retry only this enumeration, never validation or a UI write.
                    // A second failure propagates; no sleep or fallback candidates.
                    metadata["enumeration_retry_error"]=EnumerationErrorMetadata(error,1);
                    metadata["enumeration_attempts"]=2;
                    windows=enumerate();
                }
                metadata["enumeration_ok"]=true;
            }
            finally {enumerationWatch.Stop();metadata["enumeration_finished_at"]=DateTime.UtcNow.ToString("o");metadata["enumeration_elapsed_ms"]=enumerationWatch.Elapsed.TotalMilliseconds;}
            metadata["window_type_count"]=windows.Count;
            metadata["validation_started_at"]=DateTime.UtcNow.ToString("o");metadata["validation_ok"]=false;
            var validationWatch=Stopwatch.StartNew();
            try {
            metadata["stage"]="process_and_title_filter";
            var matches=windows.Where(element=>{
                var record=new Dictionary<string,object>();
                if(records.Count<16)records.Add(record);else omitted++;
                bool code=IsCode(element,record);
                if(record.ContainsKey("process_lookup_error"))lookupErrors++;
                record["process_pass"]=code;
                if(!code){record["rejected_at"]="process";return false;}
                processPass++;
                string name=element.Current.Name;record["name"]=Short(name,160);
                bool title=name.EndsWith(" - firmware - Visual Studio Code",StringComparison.Ordinal);
                record["title_pass"]=title;
                if(title)titlePass++;else record["rejected_at"]="title";
                return title;
            }).ToList();
            metadata["filters_complete"]=true;metadata["stage"]="unique_window";
            string expected=Path.Combine(workspace,"wokwi.toml");metadata["expected_path"]=expected;
            var expectedPath=new PropertyCondition(AutomationElement.NameProperty,expected,PropertyConditionFlags.IgnoreCase);
            var localWindows=matches.Where(element=>
                element.Current.Name.EndsWith(" - IoT-CNC Local - firmware - Visual Studio Code",StringComparison.Ordinal) &&
                Find(element,expectedPath,TreeScope.Descendants).Count>0).ToList();
            if(localWindows.Count>0)matches=localWindows;
            if(matches.Count!=1)throw new Exception("Expected exactly one firmware VS Code window; found "+matches.Count);
            var window=matches[0];
            metadata["stage"]="workspace";
            var paths=Find(window,expectedPath,TreeScope.Descendants);
            metadata["workspace_path_matches"]=paths.Count;
            if(paths.Count==0)throw new Exception("Workspace path could not be verified in the editor accessibility tree");
            metadata["stage"]="visible";
            if(!Visible(window))throw new Exception("Target VS Code window is unavailable");
            metadata["validation_ok"]=true;
            return window;
            } finally {validationWatch.Stop();metadata["validation_finished_at"]=DateTime.UtcNow.ToString("o");metadata["validation_elapsed_ms"]=validationWatch.Elapsed.TotalMilliseconds;}
        } catch(Exception error) {
            if((string)metadata["stage"]=="enumerate")metadata["enumeration_error"]=EnumerationErrorMetadata(error,Convert.ToInt32(metadata["enumeration_attempts"]));
            metadata["process_pass"]=processPass;metadata["title_pass"]=titlePass;metadata["process_lookup_errors"]=lookupErrors;
            metadata["filter_records"]=records;metadata["filter_records_omitted"]=omitted;
            if(recordFailure)RecordDiscoveryFailure(error,metadata);
            else {metadata["failed_at"]=DateTime.UtcNow.ToString("o");metadata["error"]=ErrorMetadata(error);error.Data["discovery"]=metadata;}
            throw;
        }
    }
    static Dictionary<string,object> DiscoveryQuery(string workspace,Func<List<AutomationElement>> enumerate,string source) {
        var result=new Dictionary<string,object>{{"source",source},{"enumeration_started_at",DateTime.UtcNow.ToString("o")}};
        var watch=Stopwatch.StartNew();List<AutomationElement> candidates=null;
        try {candidates=enumerate();}
        catch(Exception error) {result["enumeration_error"]=ErrorMetadata(error);}
        finally {watch.Stop();result["enumeration_finished_at"]=DateTime.UtcNow.ToString("o");result["enumeration_elapsed_ms"]=watch.Elapsed.TotalMilliseconds;}
        if(candidates==null){result["validation_ok"]=false;return result;}
        result["candidate_count"]=candidates.Count;
        result["validation_started_at"]=DateTime.UtcNow.ToString("o");
        try {
            // Reuse exact process/title/unique/workspace/visible checks. Suppress
            // the failure-only extra root query so this mode compares only A/B.
            var window=DiscoverWindow(workspace,()=>candidates,false,source);
            result["selected"]=new {pid=window.Current.ProcessId,hwnd=window.Current.NativeWindowHandle,name=Short(window.Current.Name,160),
                expected_workspace_file=Path.Combine(workspace,"wokwi.toml"),unique=true,workspace_verified=true};
            result["validation_ok"]=true;
        } catch(Exception error) {
            result["validation_ok"]=false;result["validation_error"]=ErrorMetadata(error);
            if(error.Data.Contains("discovery"))result["discovery"]=error.Data["discovery"];
        } finally {result["validation_finished_at"]=DateTime.UtcNow.ToString("o");}
        // Property reads happen after enumeration/validation, not atomically at
        // query time. Label their interval instead of implying a frozen tree.
        result["candidate_metadata_started_at"]=DateTime.UtcNow.ToString("o");
        var records=new List<object>();
        foreach(var element in candidates) {
            var record=new Dictionary<string,object>();
            try {
                record["type"]=element.Current.ControlType.ProgrammaticName;
                if(IsCode(element,record)){record["name"]=Short(element.Current.Name,160);record["hwnd"]=element.Current.NativeWindowHandle;}
            } catch(Exception error) {record["metadata_error"]=ErrorMetadata(error);}
            records.Add(record);
        }
        result["candidate_records"]=records;
        result["candidate_metadata_finished_at"]=DateTime.UtcNow.ToString("o");return result;
    }
    static Dictionary<string,object> CompareDiscovery(string workspace) {
        var result=new Dictionary<string,object>{{"mode","discovery-compare"},{"workspace",workspace},{"started_at",DateTime.UtcNow.ToString("o")},
            {"pid",Process.GetCurrentProcess().Id},{"session",Process.GetCurrentProcess().SessionId},{"is_64bit",Environment.Is64BitProcess},
            {"assembly_mvid",typeof(VscodeSensorHelper).Module.ModuleVersionId.ToString()},{"simulator_checked",false},{"ui_write_attempted",false}};
        var typed=DiscoveryQuery(workspace,()=>Find(AutomationElement.RootElement,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Window),TreeScope.Children),"UIAutomation.RootElement.Children(ControlType.Window)");
        var all=DiscoveryQuery(workspace,WindowCandidates,"Win32.EnumWindows(FirmwareTitle,Code).Where(ControlType.Window)");
        result["queries"]=new[]{typed,all};result["both_valid"]=(bool)typed["validation_ok"]&&(bool)all["validation_ok"];
        result["finished_at"]=DateTime.UtcNow.ToString("o");return result;
    }
    static Dictionary<string,object> Failure(Exception error) {
        var result=new Dictionary<string,object>{{"ok",false},{"error",error.Message},{"write_applied",WriteApplied},
            {"phase",Phase},{"exception",error.GetType().FullName},{"details",error.ToString()}};
        if(error.Data.Contains("discovery"))result["discovery"]=error.Data["discovery"];
        if(error.Data.Contains("serial_guard_failure"))result["serial_guard_failure"]=error.Data["serial_guard_failure"];
        return result;
    }
    // Sơ đồ phải có đúng một cảm biến DS18B20 mang id ds1.
    static void VerifyDiagram(string workspace) {
        var diagram=Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(Path.Combine(workspace,"diagram.json")));
        var parts=(System.Collections.IEnumerable)diagram["parts"];
        var sensors=new List<Dictionary<string,object>>();
        foreach(Dictionary<string,object> part in parts)if((string)part["type"]=="wokwi-ds18b20")sensors.Add(part);
        if(sensors.Count!=1 || (string)sensors[0]["id"]!="ds1")throw new Exception("Expected exactly one DS18B20 with id ds1 in the verified diagram");
    }
    // Mô phỏng nhúng phải hiển thị duy nhất và đang chạy.
    static AutomationElement Simulator(AutomationElement window) {
        var docs=Find(window,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Document),TreeScope.Descendants)
            .Where(e=>e.Current.Name=="Wokwi - World's most advanced ESP32 Simulator" && Visible(e)).ToList();
        if(docs.Count!=1)throw new Exception("Expected exactly one visible embedded Wokwi simulator; found "+docs.Count);
        var stops=Find(docs[0],new PropertyCondition(AutomationElement.NameProperty,"Stop the simulation"),TreeScope.Descendants).Where(Visible).ToList();
        if(stops.Count!=1)throw new Exception("The matched simulator is not running");
        return docs[0];
    }
    static Exception SerialGuardRejection(string message,Dictionary<string,object> g,string expectedBoot,string expectedPermit,long now,long received,string site,string stage) {
        var error=new Exception(message);
        // Failure-only: reuse the exact parsed snapshot/clock from the rejected
        // check. Never reread the file or sample a later clock for diagnostics.
        var data=new Dictionary<string,object>{{"schema",1},{"stage",stage},{"check_site",site},
            {"now_ms",now},{"received_at_ms",received},{"age_ms",now-received},{"write_applied",WriteApplied}};
        var failed=new List<string>();data["failed_predicates"]=failed;
        try {
            bool connected=(bool)g["connected"];data["connected"]=connected;
            if(!connected)failed.Add("disconnected");
            string boot=(string)g["boot"];data["observed_boot"]=Short(boot,64);data["expected_boot"]=Short(expectedBoot,64);
            if(boot!=expectedBoot)failed.Add("boot_mismatch");
            long seq=Convert.ToInt64(g["seq"]);data["seq"]=seq;
            if(seq<1)failed.Add("seq_below_one");
            if(now<received)failed.Add("timestamp_in_future");
            if(now-received>2000)failed.Add("serial_age_exceeded");
            // The serial branch precedes permit evaluation in the actual guard.
            data["permit_required"]=expectedPermit!=null;
            if(stage=="permit" && expectedPermit!=null) {
                bool present=g.ContainsKey("permit_id"),matches=present&&(string)g["permit_id"]==expectedPermit;
                bool allowedPresent=g.ContainsKey("allowed");
                data["permit_present"]=present;data["permit_matches"]=matches;data["allowed_present"]=allowedPresent;
                if(!present)failed.Add("permit_missing");else if(!matches)failed.Add("permit_mismatch");
                if(!allowedPresent)failed.Add("allowed_missing");
                else {bool allowed=(bool)g["allowed"];data["allowed"]=allowed;if(!allowed)failed.Add("permit_not_allowed");}
            }
        } catch(Exception metadataError) {data["metadata_error"]=metadataError.GetType().FullName;}
        error.Data["serial_guard_failure"]=data;return error;
    }
    // Mỗi lần ghi cần Serial mới, cùng Boot và permit còn hiệu lực.
    static void VerifySerialGuard(string file,string expectedBoot,string expectedPermit,string site) {
        string text;
        // Cho phép đổi tên nguyên tử guard trong lúc helper đang đọc.
        using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
        using(var reader=new StreamReader(stream))text=reader.ReadToEnd();
        var g=Json.Deserialize<Dictionary<string,object>>(text);
        long now=(DateTime.UtcNow.Ticks-621355968000000000L)/10000;
        long received=Convert.ToInt64(g["received_at_ms"]);
        // Từ chối ghi nếu mất Serial, sai Boot/seq hoặc dữ liệu quá 2 giây.
        if(!(bool)g["connected"] || (string)g["boot"]!=expectedBoot || Convert.ToInt64(g["seq"])<1 || now<received || now-received>2000)
            throw SerialGuardRejection("Fresh matching Serial guard is unavailable; no further UI writes",g,expectedBoot,expectedPermit,now,received,site,"serial");
        // Từ chối nếu permit mất, sai mã hoặc bị thu hồi.
        if(expectedPermit!=null && (!g.ContainsKey("permit_id") || (string)g["permit_id"]!=expectedPermit || !g.ContainsKey("allowed") || !(bool)g["allowed"]))
            throw SerialGuardRejection("Bridge write permit cancelled; no further UI writes",g,expectedBoot,expectedPermit,now,received,site,"permit");
    }
    [MTAThread]
    // Ba thao tác: discovery-compare, inspect chỉ đọc và set có guard.
    static int Main(string[] args) {
        try {
            if(args.Length<2 || (args[0]!="inspect" && args[0]!="set" && args[0]!="discovery-compare"))throw new Exception("Usage: helper inspect|set|discovery-compare <workspace> [target]");
            var workspace=Path.GetFullPath(args[1]);Phase="diagram";VerifyDiagram(workspace);
            if(args[0]=="discovery-compare") {
                if(args.Length!=2)throw new Exception("Discovery comparison accepts workspace only");
                var comparison=CompareDiscovery(workspace);Console.WriteLine(Json.Serialize(comparison));return (bool)comparison["both_valid"]?0:1;
            }
            Phase="window";var window=Window(workspace);Phase="simulator";var sim=Simulator(window);
            Phase="controls";
            var all=Find(sim,new OrCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Slider),
                new PropertyCondition(AutomationElement.NameProperty,"DS18B20"),
                new PropertyCondition(AutomationElement.NameProperty,"DALLAS DS18B20 TEMPERATURE SENSOR")),TreeScope.Descendants);
            var candidates=all.Where(e=>Visible(e) && (e.Current.Name.IndexOf("DS18",StringComparison.OrdinalIgnoreCase)>=0 || e.Current.ControlType==ControlType.Slider)).ToList();
            var result=new Dictionary<string,object>{{"ok",true},{"workspace",workspace},{"window",window.Current.Name},{"hwnd",window.Current.NativeWindowHandle},{"part_id","ds1"},{"candidates",candidates.Select(Describe).ToArray()}};
            var headers=all.Where(e=>Visible(e) && e.Current.Name=="DALLAS DS18B20 TEMPERATURE SENSOR").ToList();
            var sliders=all.Where(e=>Visible(e) && e.Current.ControlType==ControlType.Slider).ToList();
            if(args[0]=="set" && (headers.Count!=1||sliders.Count!=1))throw new Exception("DS18B20 popup/range is closed or ambiguous; no write performed");
            if(headers.Count==1 && sliders.Count==1) {
                object pattern;if(!sliders[0].TryGetCurrentPattern(RangeValuePattern.Pattern,out pattern))throw new Exception("Slider does not support native RangeValuePattern");
                var range=(RangeValuePattern)pattern;
                if(range.Current.Minimum!=-55 || range.Current.Maximum!=125 || range.Current.IsReadOnly)throw new Exception("Unrecognized or read-only DS18B20 range");
                result["before"]=range.Current.Value;result["minimum"]=range.Current.Minimum;result["maximum"]=range.Current.Maximum;
                if(args[0]=="set") {
                    if(args.Length!=5 && args.Length!=6)throw new Exception("Set requires target, live Serial guard path, expected Boot and optional bridge permit");
                    string permit=args.Length==6?args[5]:null;
                    double target=double.Parse(args[2],CultureInfo.InvariantCulture);
                    if(double.IsNaN(target)||double.IsInfinity(target)||target<-55||target>125)throw new Exception("Target outside DS18B20 range");
                    // Resolve and validate again immediately before the only UI write.
                    if(Window(workspace).Current.NativeWindowHandle!=window.Current.NativeWindowHandle)throw new Exception("Window identity changed");
                    Simulator(window);
                    VerifySerialGuard(args[3],args[4],permit,"before_set_value");
                    WriteApplied=true;result["applied_at_ms"]=(DateTime.UtcNow.Ticks-621355968000000000L)/10000;
                    // Đổi nhiệt độ tại thanh ds1 đã được xác minh; không ghi trực tiếp telemetry.
                    range.SetValue(target);
                    // Chromium acknowledges the accessibility action asynchronously.
                    // Observe the public range until confirmed, with a bounded wait.
                    // Chờ UI xác nhận nhiệt mới tối đa một giây, vẫn kiểm guard trong lúc chờ.
                    var acknowledgement=Stopwatch.StartNew();
                    while(Math.Abs(range.Current.Value-target)>0.11 && acknowledgement.ElapsedMilliseconds<1000) {
                        VerifySerialGuard(args[3],args[4],permit,"await_set_value_ack");Thread.Sleep(50);
                    }
                    result["target"]=target;result["after"]=range.Current.Value;
                    VerifySerialGuard(args[3],args[4],permit,"after_set_value_ack");
                    if(Math.Abs(range.Current.Value-target)>0.11)throw new Exception("Native slider did not confirm target");
                }
            }
            Console.WriteLine(Json.Serialize(result));return 0;
        } catch(Exception e) {Console.WriteLine(Json.Serialize(Failure(e)));return 1;}
    }
}
