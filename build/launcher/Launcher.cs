// Programa individual (gEdition Docs.exe, gEdition Sheets.exe…): abre o gEdition.exe da mesma
// pasta já no editor certo, com os arquivos recebidos. O instalador e a barra de tarefas
// mostram o nome e o ícone deste executável.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("@NAME@")]
[assembly: AssemblyProduct("gEdition")]
[assembly: AssemblyCompany("gEdition")]
[assembly: AssemblyVersion("@VERSION@.0")]
[assembly: AssemblyFileVersion("@VERSION@.0")]

static class Launcher
{
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int processId);

    // Mesma regra que o Windows usa para separar os argumentos (CommandLineToArgvW)
    static string Quote(string arg)
    {
        var text = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in arg)
        {
            if (c == '\\') { slashes++; continue; }
            text.Append('\\', c == '"' ? slashes * 2 + 1 : slashes);
            slashes = 0;
            text.Append(c);
        }
        return text.Append('\\', slashes * 2).Append('"').ToString();
    }

    [STAThread]
    static int Main(string[] args)
    {
        string folder = AppDomain.CurrentDomain.BaseDirectory;
        string app = Path.Combine(folder, "gEdition.exe");
        if (!File.Exists(app))
        {
            MessageBox.Show("O gEdition não foi encontrado em:\n" + folder + "\n\nInstale o gEdition de novo.",
                "@NAME@", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        var line = new StringBuilder("--module=@MODULE@");
        foreach (string arg in args) line.Append(' ').Append(Quote(arg));
        try
        {
            // Deixa a janela do gEdition que já está aberta vir para a frente
            AllowSetForegroundWindow(-1);
            Process.Start(new ProcessStartInfo(app, line.ToString())
            {
                UseShellExecute = false,
                WorkingDirectory = Environment.CurrentDirectory,
            });
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show("Não foi possível abrir o programa.\n\n" + error.Message,
                "@NAME@", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
