using System.Text.Json;
using System.Text.RegularExpressions;
using YoutubeExplode;
using YoutubeExplode.Videos.Streams;

static void Emit(object value) { Console.WriteLine(JsonSerializer.Serialize(value)); Console.Out.Flush(); }
using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(180));
try {
    var line = await Console.In.ReadLineAsync();
    if (line is null || line.Length > 16384) throw new ArgumentException();
    using var request = JsonDocument.Parse(line);
    string videoId = request.RootElement.GetProperty("videoId").GetString()!;
    string directory = request.RootElement.GetProperty("directory").GetString()!;
    if (!Regex.IsMatch(videoId, "^[A-Za-z0-9_-]{11}$") || !Path.IsPathFullyQualified(directory) || !Directory.Exists(directory)) throw new ArgumentException();
    using var youtube = new YoutubeClient();
    var video = await youtube.Videos.GetAsync(videoId, timeout.Token);
    var duration = video.Duration?.TotalSeconds ?? 0;
    if (duration <= 0 || duration > 1200) throw new InvalidDataException("LIMIT_EXCEEDED");
    var manifest = await youtube.Videos.Streams.GetManifestAsync(videoId, timeout.Token);
    var audio = manifest.GetAudioOnlyStreams().GetWithHighestBitrate();
    const long maxBytes = 200 * 1024 * 1024;
    if (audio.Size.Bytes > maxBytes) throw new InvalidDataException("LIMIT_EXCEEDED");
    await using var input = await youtube.Videos.Streams.GetAsync(audio, timeout.Token);
    await using (var output = new FileStream(Path.Join(directory, "source.media"), FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true)) {
        byte[] buffer = new byte[65536]; long downloaded = 0;
        var last = DateTime.UtcNow;
        int count;
        while ((count = await input.ReadAsync(buffer, timeout.Token)) > 0) {
            downloaded += count;
            if (downloaded > maxBytes) throw new InvalidDataException("LIMIT_EXCEEDED");
            await output.WriteAsync(buffer.AsMemory(0, count), timeout.Token);
            if ((DateTime.UtcNow - last).TotalMilliseconds >= 250) {
                Emit(new {stage="downloading",downloadedBytes=downloaded,totalBytes=(long)audio.Size.Bytes});last=DateTime.UtcNow;
            }
        }
        if (downloaded == 0) throw new InvalidDataException();
        Emit(new {stage="downloading",downloadedBytes=downloaded,totalBytes=downloaded});
    }
    Emit(new {stage="downloaded",title=video.Title[..Math.Min(video.Title.Length,300)],durationSeconds=duration});
    return 0;
} catch (Exception error) {
    string code = error.Message == "LIMIT_EXCEEDED" ? "LIMIT_EXCEEDED" :
        error is OperationCanceledException ? "JOB_TIMEOUT" :
        error is HttpRequestException ? "NETWORK_ERROR" : "SOURCE_UNAVAILABLE";
    Emit(new {stage="error",code});
    return 1;
}
