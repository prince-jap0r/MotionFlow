# MotionFlow Studio v1.0 (Native Engine • Offline • Portable `.exe`)

সম্পূর্ণ **Supabase-মুক্ত**, **অফলাইন-ফার্স্ট**, **নেটিভ TypeScript/React ইঞ্জিন**—`Video-Template.zip`-এর সেরা ৫টি এডিটিং আইডিয়া (`Smart Hook`, `Content-Aware Auto Layout`, `Noto Serif Bengali + Hind Siliguri`, `Auto-SFX Pairing`, এবং `Clean YouTube vs Burned-in Caption Mode`) সরাসরি এর ভেতরেই তৈরি করা হয়েছে।

## চালানো ও `.exe` বানানো
Windows পিসিতে (Node.js 20+ লাগবে):
```bash
npm install
npm run dev             # ডেভেলপমেন্ট
npm run build:portable  # release/MotionFlow-Studio-Portable.exe
npm run build:win       # release/MotionFlow-Studio-Setup.exe
```
FFmpeg অ্যাপের ভেতরেই প্যাক হয়, আলাদা ইনস্টল লাগে না।

## ফিচার
- স্ক্রিপ্ট থেকে অটো টাইমলাইন (লেআউট, টোন, SFX, BGM), Scene JSON ইমপোর্ট
- ভিডিও/ছবি/অডিও/SRT ইমপোর্ট, PiP/লোগো ওভারলে, green screen, রং ঠিক করা, ট্রানজিশন
- টাইমলাইন: টেনে সরানো, দুই পাশ থেকে ট্রিম, snap, split, duplicate, zoom, mute/lock, undo/redo
- MP4 এক্সপোর্ট (H.264 + AAC), SRT এক্সপোর্ট, প্রজেক্ট সেভ/লোড, অটো-সেভ
- Cartesia ভয়েসওভার (নিজের API key, ইন্টারনেট লাগবে)

কিবোর্ড: `Space` প্লে, `S` split, `Delete` মুছুন, `Ctrl+Z / Ctrl+Y`।

## জেনে রাখুন
- `.mfs.json` প্রজেক্ট ফাইলে মিডিয়ার পাথ থাকে, ফাইল নিজে থাকে না। মিডিয়া সরালে আবার ইমপোর্ট করতে হবে।
- ভিডিও হিসেবে MP4 (H.264) বা WebM ব্যবহার করুন; কিছু MOV (যেমন HEVC) প্রিভিউ নাও হতে পারে।
- `.exe` কোড-সাইন করা নয়।

## AI Video Production Studio (v1.1 নতুন ফিচার)
উপরের **AI Studio** বাটনে ক্লিক করলেই ৬টি মডিউল একসাথে পাবেন:
1. **Script to Video:** স্ক্রিপ্ট থেকে Scene, Timeline ও Visual Storyboard (অফলাইন স্মার্ট রুল + ঐচ্ছিক OpenRouter AI)।
2. **Auto Captions:** Word-level Timestamp, `.srt` ও `.json` এক্সপোর্ট + Whisper/OpenAI/Groq BYOK ট্রান্সক্রিপশন।
3. **Voice Studio:** Cartesia (48kHz), ElevenLabs ও OpenAI/Compatible TTS প্রোভাইডার + ভয়েস পিকার।
4. **Smart B-Roll:** স্ক্রিপ্ট বুঝে ছবি/ভিডিও সার্চ কিওয়ার্ড, লোকাল অ্যাসেট ম্যাচ ও SFX প্রস্তাব।
5. **Auto Director:** FFmpeg Silence Detection, দীর্ঘ সিন কাট পরামর্শ ও ট্রানজিশন অপটিমাইজেশন।
6. **Smart Subtitle Designer:** বাংলা ও ইংরেজি `Word Highlight`, `Karaoke`, `Bounce`, `Box`, `Glow`, `Neon`, `Minimal` অ্যানিমেটেড ক্যাপশন (প্রিভিউ ও MP4 এক্সপোর্টে হুবহু একই!)।
