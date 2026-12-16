# SteamVR unter CrossOver (15.12.2026): geht nicht

Versuch: Windows-Steam in der CrossOver-Bottle „Steam“ (CrossOver 26.3, win10_64),
SteamVR 2.19.7 installiert (5,4 GB), eingebauter Treiber `null` als Headset
(`Steam/config/steamvr.vrsettings`: `driver_null.enable`, `steamvr.forcedDriver = null`,
`requireHmd = false`).

- `vrserver` startet und meldet das Null-Headset.
- `vrcompositor` legt das D3D11-Gerät an (Apple M5 Pro), misst die GPU und stirbt dann mit
  `Failed to create shared frame info constant buffer!` →
  `VRInitError_Compositor_CreateSharedFrameInfoConstantBuffer`.
- Gleich mit allen drei Grafikwegen der Bottle (`CX_GRAPHICS_BACKEND` in `cxbottle.conf`):
  `wined3d` (Nils' Einstellung), `dxvk`, `d3dmetal`. Keiner kann D3D11-Ressourcen über
  Prozessgrenzen teilen.

Das ist kein Einstellungsproblem: Der Compositor ist ein eigener Prozess, und jedes
OpenVR-Spiel reicht ihm seine Augenbilder als geteilte Textur. Ohne geteilte Ressourcen
kein SteamVR, auch nicht mit eigenem Treiber.

**Was gehen könnte:** am Compositor vorbei, alles im Prozess des Spiels.
[OpenComposite](https://gitlab.com/znixian/OpenOVR) ersetzt `openvr_api.dll` und übersetzt
OpenVR auf OpenXR; dazu eine eigene kleine OpenXR-Laufzeit (Windows-DLL, D3D11), die die
Swapchain-Bilder im selben Prozess zurückliest und an den Mac-Host schickt und von ihm die
Posen der Quest bekommt. Umgesetzt: [VR-Spiele unter CrossOver](openxr-wine.md).

Hinweis: CrossOver-Kommandozeile (`.../CrossOver/bin/wine --bottle Steam ...`) braucht
`/tmp/hook.dylib` (legt der Start der CrossOver-App an).
