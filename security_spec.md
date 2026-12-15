# Firestore Security Specification & Red-Team Payloads

## Data Invariants
1. **UserProfile (`/users/{userId}`)**: A user profile can only be read, created, or updated by the verified authenticated user matching `userId == request.auth.uid` and `data.uid == request.auth.uid`.
2. **CampaignSave (`/campaigns/{saveId}`)**: Every campaign save belongs strictly to `ownerId == request.auth.uid`. `createdAt` and `ownerId` and `id` are immutable after creation; `updatedAt` must equal `request.time`. List queries must enforce `resource.data.ownerId == request.auth.uid`.
3. **FortressMap (`/fortresses/{mapId}`)**: Every custom fortress map belongs strictly to `ownerId == request.auth.uid`. Public maps (`isPublic == true`) may be read or listed by verified signed-in users; private maps (`isPublic == false`) may only be read, listed, updated, or deleted by their owner.

## Dirty Dozen Adversarial Payloads
1. **Shadow Field Injection on Profile**: `{ uid: "u1", displayName: "Liu Bei", preferredLang: "bilingual", victories: 0, battlesPlayed: 0, updatedAt: SERVER_TIME, isAdmin: true }` -> Rejected by `hasOnly(...)`.
2. **Owner Spoofing on CampaignSave Create**: `{ id: "c1", ownerId: "victim_uid", ... }` -> Rejected by `data.ownerId == request.auth.uid`.
3. **Unverified Email Bypass**: Request with `email_verified: false` attempting `create` on `/campaigns/c1` -> Rejected by `isVerified()`.
4. **Oversized ID Poisoning**: Document ID of 200 characters or containing `/` or `$` on `/fortresses/{mapId}` -> Rejected by `isValidId(mapId)`.
5. **Client Timestamp Forgery**: `createdAt` set to a past ISO string or client Date instead of `request.time` -> Rejected by `incoming().createdAt == request.time`.
6. **Immutable Owner Mutation on Update**: Updating `/campaigns/c1` with `ownerId` changed -> Rejected by `affectedKeys().hasOnly(...)` and `incoming().ownerId == existing().ownerId`.
7. **Immutable CreatedAt Mutation on Update**: Updating `/fortresses/m1` with modified `createdAt` -> Rejected by `incoming().createdAt == existing().createdAt`.
8. **Unbounded Array Resource Exhaustion on FortressMap**: `terrainRows` with 120 rows -> Rejected by `data.terrainRows.size() <= 64`.
9. **Array Element Type Poisoning**: `terrainRows[0]` set to an integer instead of a string -> Rejected by `data.terrainRows[0] is string`.
10. **Blanket List Scraping on Campaigns**: Querying `/campaigns` without `where('ownerId', '==', uid)` -> Rejected by `allow list: if isSignedIn() && isVerified() && resource.data.ownerId == request.auth.uid`.
11. **Private Fortress Unauthorized Read**: Reading `/fortresses/m_private` where `isPublic == false` as another user -> Rejected by `allow get`.
12. **Oversized Title / String Exhaustion**: `title` with 500 characters on `/fortresses/m1` -> Rejected by `data.title.size() <= 80`.
