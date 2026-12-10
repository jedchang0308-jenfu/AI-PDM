using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;

// Test-only authoring of copied CAD quantity and BOM display fixtures.
internal static class Dev129BomQuantityFixture
{
    [STAThread]
    private static int Main(string[] args)
    {
        object app = null, document = null, manager = null, configuration = null;
        SolidWorksDocumentManagerRuntime runtime = null;
        string stage="arguments";
        try
        {
            if (args.Length != 2) throw new InvalidDataException();
            string root = Path.GetFullPath(args[0]).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string source = Path.GetFullPath(args[1]);
            bool assembly = source.EndsWith(".SLDASM", StringComparison.OrdinalIgnoreCase);
            if (!source.StartsWith(root, StringComparison.OrdinalIgnoreCase) || (!assembly && !source.EndsWith(".SLDPRT", StringComparison.OrdinalIgnoreCase))) throw new InvalidDataException();
            var input = new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(Console.In.ReadToEnd());
            stage="runtime";
            runtime = SolidWorksDocumentManagerRuntime.Load();
            app = runtime.CreateApplication(input["key"]);
            input["key"] = null;
            int error;
            stage="open";
            document = runtime.OpenDocument(app, source, assembly ? 2 : 1, out error);
            if (document == null || error != 0) throw new InvalidDataException();
            Type propertyType = Assembly.LoadFrom(runtime.InteropAssemblyPath).GetType("SolidWorks.Interop.swdocumentmgr.SwDmCustomInfoType", true);
            stage="document-properties";
            if (!assembly) {
                Set(runtime, "ISwDMDocument", document, propertyType, "UNIT_OF_MEASURE", "BOM_QTY");
                Set(runtime, "ISwDMDocument", document, propertyType, "BOM_QTY", input["quantity"]);
                Set(runtime, "ISwDMDocument", document, propertyType, "Unit", "EA");
            }
            stage="configuration";
            manager = runtime.GetConfigurationManager(document);
            Array names=runtime.GetConfigurationNames(manager,out error) as Array;
            if (names == null || error != 0) throw new InvalidDataException();
            foreach(object name in names)
            {
                configuration=runtime.GetConfigurationByName(manager,Convert.ToString(name),out error);
                if (configuration == null || error != 0) throw new InvalidDataException();
                stage="configuration-properties";
                if (assembly) {
                    int display = Int32.Parse(input["display"]);
                    if (display < 0 || display > 2) throw new InvalidDataException();
                    runtime.AssemblySetProperty("ISwDMConfiguration15", configuration, "ShowChildComponentsInBOM2", display);
                } else {
                    Set(runtime, "ISwDMConfiguration", configuration, propertyType, "UNIT_OF_MEASURE", "BOM_QTY");
                    Set(runtime, "ISwDMConfiguration", configuration, propertyType, "BOM_QTY", input["quantity"]);
                    Set(runtime, "ISwDMConfiguration", configuration, propertyType, "Unit", "EA");
                }
                SolidWorksDocumentManagerRuntime.Release(configuration);configuration=null;
            }
            stage="save";
            if (Convert.ToInt32(runtime.AssemblyInvoke("ISwDMDocument", document, "Save")) != 0) throw new InvalidDataException();
            Console.WriteLine("SAVED_COPIED_FIXTURE");
            return 0;
        }
        catch(Exception error) { Console.WriteLine("NATIVE_FIXTURE_AUTHORING_FAILED "+stage+" "+error.GetType().Name+" "+error.HResult); return 1; }
        finally
        {
            SolidWorksDocumentManagerRuntime.Release(configuration);
            SolidWorksDocumentManagerRuntime.Release(manager);
            if (document != null && runtime != null) runtime.CloseDocument(document);
            SolidWorksDocumentManagerRuntime.Release(document);
            SolidWorksDocumentManagerRuntime.Release(app);
        }
    }
    private static void Set(SolidWorksDocumentManagerRuntime runtime, string type, object target, Type valueType, string name, string value)
    {
        Array names = runtime.AssemblyInvoke(type, target, "GetCustomPropertyNames") as Array;
        bool exists = false;
        if (names != null) foreach (object current in names) if (String.Equals(Convert.ToString(current), name, StringComparison.Ordinal)) exists = true;
        if (exists) runtime.AssemblyInvoke(type, target, "SetCustomProperty", name, value);
        else runtime.AssemblyInvoke(type, target, "AddCustomProperty", name, Enum.ToObject(valueType, 30), value);
    }
}
