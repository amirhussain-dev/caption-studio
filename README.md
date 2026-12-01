# Caption Studio

[Open Caption Studio](https://amirhussain-dev.github.io/caption-studio/)

Caption Studio generates timed subtitles from a recording. Choose a video or audio file, select the spoken language or use auto-detect, and press **Generate with AI**. Review the generated track and download SRT or WebVTT. There is no account or API key.

- **Local AI.** The first run downloads a multilingual Whisper model and WebAssembly runtime. A background worker processes the recording inside the browser. Neither the video nor the audio is uploaded. A current desktop browser and a good connection for the first download are recommended.
- **Media.** Choose files up to 20 minutes and 200 MiB. Web Audio decodes supported formats. A pinned FFmpeg WebAssembly decoder loads on demand for unsupported containers. MP3 and WAV are good fallback inputs. In-browser preview depends on browser codecs.
- **Review.** Seek and loop cues, set boundaries from the playhead, split a cue, shift the track by milliseconds, and filter for timing or readability issues. Different audio quality, accents, and mixed languages can affect transcription. Check the generated names and timing.
- **Import and export.** Caption Studio accepts plain SRT and WebVTT and exports both formats. Some imported styling and positioning may be simplified.
- **Local storage.** The active track is saved in this browser. Uploading a new recording does not erase it. Confirm before replacing your saved cues with generated ones.

Serve this directory over HTTP for local development. The inference and decoding workers are ES modules. Directly opening the HTML as a local file may block workers.

## Components

- [OpenAI Whisper](https://github.com/openai/whisper) with the [timestamped ONNX conversion](https://huggingface.co/onnx-community/whisper-tiny_timestamped), pinned to a model revision.
- [Hugging Face Transformers.js 3.8.1](https://huggingface.co/docs/transformers.js/v3.8.1/en/api/pipelines) and ONNX Runtime Web run inference in the worker.
- The MIT-licensed [FFmpeg.wasm wrapper](https://github.com/ffmpegwasm/ffmpeg.wasm) is vendored at version 0.12.15. The on-demand core uses version 0.12.10 from the public CDN.

Built by [Amir Hussain](https://github.com/amirhussain-dev).
