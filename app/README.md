# OmniChat 

OmniChat is a high-performance, real-time multimedia chat application.

## Setup Checklist

1. [x] Provision Firebase (completed via AI Studio integration)
2. [x] Create project structure (HTML/JS/CSS)
3. [x] Implement Vanilla JS router and Auth wrappers
4. [x] Deploy strict Firestore Rules (rules_version = '2')
5. [ ] Connect Metered.ca TURN server config in `calls.js` (see below)
6. [ ] Deploy to Netlify

## Environment Variables
If not run inside AI Studio, ensure Netlify has:
| Key | Value |
|---|---|
| SUPABASE_URL | not applicable (migrated to Firebase per context) |
| NEXT_PUBLIC_FIREBASE_API_KEY | Firebase web api key |

## Architecture Diagram

```ascii
+-----------------------+       +------------------------+
|   Client (Browser)    +<----->+  Firebase Firestore    |
|   - Vanilla JS        |       |  - Realtime messaging  |
|   - WebRTC Calls      +---+   |  - Presence & Data     |
|   - IndexedDB caching |   |   +------------------------+
+-----------------------+   |
                            |   +------------------------+
+-----------------------+   +-->+ Firebase Cloud Fns     |
|   TURN Server         |       | - Push Notifications   |
|   (Metered.ca)        +<------+ - Scheduled Deletions  |
|   - NAT traversal     |       +------------------------+
+-----------------------+
```

## Troubleshooting FAQ
**Q: Chat does not load**  
A: Ensure you have accepted the Firebase Terms of Service and `firebase-applet-config.json` exists. Check the browser console.

**Q: Calls fail to connect**  
A: Confirm that `iceServers` is correctly pointing to an active STUN and TURN server. Free tiers (like Metered.ca) sometimes block IPs if usage spikes over 50GB.
