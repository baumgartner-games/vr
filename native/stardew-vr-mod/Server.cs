using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using StardewModdingAPI;

namespace StardewVrMod;

/// <summary>
/// **Der kleine Server im Spiel** — HTTP für Karte und Bilder, ein WebSocket
/// für den laufenden Zustand hinaus und die Eingaben herein.
///
/// Er läuft auf eigenen Fäden und fasst das Spiel **nie** an: Was er vom Spiel
/// ausliefert, hat der Spielfaden vorher als fertige Bytes hinterlegt
/// (<see cref="Publish"/>), und was er hereinbekommt, gibt er als Text an
/// <see cref="OnMessage"/> weiter, die es in eine Warteschlange für den
/// Spielfaden legt.
/// </summary>
internal sealed class Server : IDisposable
{
    private readonly HttpListener listener = new();
    private readonly IMonitor monitor;
    private readonly ConcurrentDictionary<string, (byte[] Body, string Type)> files = new();
    private readonly ConcurrentDictionary<Guid, Channel<(byte[] Data, WebSocketMessageType Type)>> clients = new();
    private readonly CancellationTokenSource stop = new();

    /// <summary>Text, den eine Seite über den WebSocket schickt (Eingaben). Läuft auf einem fremden Faden.</summary>
    public Action<string> OnMessage = _ => { };

    /// <summary>Ein Befehl über HTTP (<c>POST /befehl/&lt;name&gt;</c>). Läuft auf einem fremden Faden.</summary>
    public Func<string, string> OnCommand = _ => "unbekannt";

    public int ClientCount => this.clients.Count;

    public Server(int port, bool localOnly, IMonitor monitor)
    {
        this.monitor = monitor;
        // `localhost` reicht für die Quest am USB-Kabel (`adb reverse`); wer
        // über WLAN will, schaltet `NurLokal` in config.json aus.
        this.listener.Prefixes.Add(localOnly ? $"http://localhost:{port}/" : $"http://*:{port}/");
    }

    public void Start()
    {
        this.listener.Start();
        _ = Task.Run(this.AcceptLoop);
    }

    /// <summary>Eine Datei hinterlegen, die unter <paramref name="path"/> ausgeliefert wird.</summary>
    public void Publish(string path, byte[] body, string type) => this.files[path] = (body, type);

    /// <summary>Eine hinterlegte Datei wieder wegnehmen (ersetzte Bilder sollen nicht ewig im Speicher liegen).</summary>
    public void Remove(string path)
    {
        if (!string.IsNullOrEmpty(path)) this.files.TryRemove(path, out _);
    }

    /// <summary>An alle verbundenen Seiten schicken. Wer nicht nachkommt, verliert die ältesten Nachrichten.</summary>
    public void Broadcast(byte[] data, bool binary)
    {
        var type = binary ? WebSocketMessageType.Binary : WebSocketMessageType.Text;
        foreach (var channel in this.clients.Values)
            channel.Writer.TryWrite((data, type));
    }

    public void BroadcastText(string text) => this.Broadcast(Encoding.UTF8.GetBytes(text), binary: false);

    private async Task AcceptLoop()
    {
        while (!this.stop.IsCancellationRequested)
        {
            HttpListenerContext context;
            try
            {
                context = await this.listener.GetContextAsync();
            }
            catch when (this.stop.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                this.monitor.Log($"Server: {ex.Message}", LogLevel.Warn);
                continue;
            }
            _ = Task.Run(() => this.Handle(context));
        }
    }

    private async Task Handle(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;
        try
        {
            response.AddHeader("Access-Control-Allow-Origin", "*");
            response.AddHeader("Access-Control-Allow-Headers", "*");
            response.AddHeader("Cache-Control", "no-store");
            string path = request.Url?.AbsolutePath ?? "/";
            // Hinter dem Vite-Proxy kommt alles unter /sdv/ an.
            if (path.StartsWith("/sdv/")) path = path.Substring(4);

            if (request.HttpMethod == "OPTIONS")
            {
                response.StatusCode = 204;
                response.Close();
                return;
            }
            if (path == "/ws" && request.IsWebSocketRequest)
            {
                var ws = await context.AcceptWebSocketAsync(null);
                await this.RunSocket(ws.WebSocket);
                return;
            }
            if (path.StartsWith("/befehl/"))
            {
                string answer = this.OnCommand(path.Substring("/befehl/".Length) + request.Url!.Query);
                this.Send(response, Encoding.UTF8.GetBytes(answer), "text/plain; charset=utf-8");
                return;
            }
            if (this.files.TryGetValue(path, out var file))
            {
                this.Send(response, file.Body, file.Type);
                return;
            }
            response.StatusCode = 404;
            this.Send(response, Encoding.UTF8.GetBytes("nicht da: " + path), "text/plain");
        }
        catch (Exception ex)
        {
            this.monitor.Log($"Server: {ex.Message}", LogLevel.Trace);
            try { response.Abort(); } catch { /* schon weg */ }
        }
    }

    private void Send(HttpListenerResponse response, byte[] body, string type)
    {
        response.ContentType = type;
        response.ContentLength64 = body.Length;
        response.OutputStream.Write(body, 0, body.Length);
        response.Close();
    }

    private async Task RunSocket(WebSocket ws)
    {
        var id = Guid.NewGuid();
        var channel = Channel.CreateBounded<(byte[], WebSocketMessageType)>(
            new BoundedChannelOptions(6) { FullMode = BoundedChannelFullMode.DropOldest });
        this.clients[id] = channel;
        this.monitor.Log("VR-Seite verbunden.", LogLevel.Info);

        var sender = Task.Run(async () =>
        {
            await foreach (var (data, type) in channel.Reader.ReadAllAsync(this.stop.Token))
            {
                if (ws.State != WebSocketState.Open) break;
                await ws.SendAsync(data, type, true, this.stop.Token);
            }
        });

        var buffer = new byte[16 * 1024];
        var message = new List<byte>();
        try
        {
            while (ws.State == WebSocketState.Open && !this.stop.IsCancellationRequested)
            {
                var result = await ws.ReceiveAsync(buffer, this.stop.Token);
                if (result.MessageType == WebSocketMessageType.Close) break;
                message.AddRange(new ArraySegment<byte>(buffer, 0, result.Count));
                if (!result.EndOfMessage) continue;
                if (result.MessageType == WebSocketMessageType.Text)
                    this.OnMessage(Encoding.UTF8.GetString(message.ToArray()));
                message.Clear();
            }
        }
        catch (Exception ex)
        {
            this.monitor.Log($"WebSocket: {ex.Message}", LogLevel.Trace);
        }
        finally
        {
            this.clients.TryRemove(id, out _);
            channel.Writer.TryComplete();
            this.monitor.Log("VR-Seite getrennt.", LogLevel.Info);
            try { await sender; } catch { /* beim Trennen egal */ }
            ws.Dispose();
        }
    }

    public void Dispose()
    {
        this.stop.Cancel();
        try { this.listener.Stop(); } catch { /* schon zu */ }
    }
}
