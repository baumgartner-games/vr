using System;
using System.IO;
using System.IO.Compression;

namespace StardewVrMod;

/// <summary>
/// **Ein kleiner PNG-Schreiber** — RGBA, 8 Bit, Filter „Sub" je Zeile.
///
/// Er steht hier, weil das Bild aus einem RenderTarget kommt und nicht aus
/// einer Datei: <c>Texture2D.SaveAsPng</c> gibt es zwar, aber sein Weg
/// unterscheidet sich zwischen den MonoGame-Fassungen, und eine Seite, die
/// mitten im Spiel nichts mehr bekommt, sucht niemand im Kodierer. Die Bytes
/// sind **vormultipliziert** (so zeichnet der SpriteBatch); halbdurchsichtige
/// Pixel werden hier zurückgerechnet, sonst wären Schatten zu dunkel.
/// </summary>
internal static class Png
{
    private static readonly uint[] CrcTable = BuildCrcTable();

    public static byte[] Encode(byte[] rgba, int width, int height)
    {
        int stride = width * 4;
        var raw = new byte[(stride + 1) * height];
        for (int y = 0; y < height; y++)
        {
            int src = y * stride;
            int dst = y * (stride + 1);
            raw[dst] = 1; // Sub
            for (int x = 0; x < stride; x += 4)
            {
                byte a = rgba[src + x + 3];
                byte r = rgba[src + x], g = rgba[src + x + 1], b = rgba[src + x + 2];
                if (a > 0 && a < 255)
                {
                    r = (byte)Math.Min(255, r * 255 / a);
                    g = (byte)Math.Min(255, g * 255 / a);
                    b = (byte)Math.Min(255, b * 255 / a);
                }
                else if (a == 0)
                {
                    r = g = b = 0;
                }
                rgba[src + x] = r;
                rgba[src + x + 1] = g;
                rgba[src + x + 2] = b;
            }
            for (int x = 0; x < stride; x++)
            {
                byte left = x >= 4 ? rgba[src + x - 4] : (byte)0;
                raw[dst + 1 + x] = (byte)(rgba[src + x] - left);
            }
        }

        using var output = new MemoryStream();
        output.Write(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 });
        var header = new byte[13];
        WriteBe(header, 0, (uint)width);
        WriteBe(header, 4, (uint)height);
        header[8] = 8; // Bit je Kanal
        header[9] = 6; // RGBA
        WriteChunk(output, "IHDR", header);

        using (var compressed = new MemoryStream())
        {
            using (var z = new ZLibStream(compressed, CompressionLevel.Fastest, leaveOpen: true))
                z.Write(raw, 0, raw.Length);
            WriteChunk(output, "IDAT", compressed.ToArray());
        }
        WriteChunk(output, "IEND", Array.Empty<byte>());
        return output.ToArray();
    }

    private static void WriteChunk(Stream s, string type, byte[] data)
    {
        var len = new byte[4];
        WriteBe(len, 0, (uint)data.Length);
        s.Write(len);
        var typeBytes = System.Text.Encoding.ASCII.GetBytes(type);
        s.Write(typeBytes);
        s.Write(data);
        uint crc = 0xFFFFFFFF;
        crc = Crc(crc, typeBytes);
        crc = Crc(crc, data);
        var crcBytes = new byte[4];
        WriteBe(crcBytes, 0, crc ^ 0xFFFFFFFF);
        s.Write(crcBytes);
    }

    private static uint Crc(uint crc, byte[] data)
    {
        foreach (byte b in data)
            crc = CrcTable[(crc ^ b) & 0xFF] ^ (crc >> 8);
        return crc;
    }

    private static void WriteBe(byte[] buffer, int offset, uint value)
    {
        buffer[offset] = (byte)(value >> 24);
        buffer[offset + 1] = (byte)(value >> 16);
        buffer[offset + 2] = (byte)(value >> 8);
        buffer[offset + 3] = (byte)value;
    }

    private static uint[] BuildCrcTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            uint c = n;
            for (int k = 0; k < 8; k++)
                c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
            table[n] = c;
        }
        return table;
    }
}
