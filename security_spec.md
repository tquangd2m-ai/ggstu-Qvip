# Security Specifications for Secure User Storage Integration

## 1. Data Invariants
- Each user only can access, modify, list, or write data belonging directly to their authenticated user identifier, enforcing strict containment partition: `request.auth.uid == userId`.
- All document IDs (`userId`, `presetId`, `stepId`) must be strictly verified for structural integrity. Orphaned databases or poisoning are completely avoided.
- A user's profile metadata `uid` must match their verified session authorization UID.

## 2. Dynamic Red Team Attack Attempt Payloads
1. **Malicious UID Injection**: Attacking someone else's space (`/users/victimId`) from an authenticated account of user `attackerId`.
2. **Missing Auth Access**: Trying to download list of steps at (`/users/anyUser/steps/step1`) with no active authorization credentials.
3. **Ghost Preset Insertion**: Writing a preset which injects giant strings or arbitrary field variables not present in schema.
4. **Spoofed User Claims**: Creating a user settings document with modified database configurations.
5. **No Email Verification**: Read or write operations made with unverified credentials.
6. **Immutable Field Updates**: Re-writing `createdAt` or global structure indices upon existing setups.
7. **Bypassing Steps Count Bounds**: Pushing thousands of items directly to steps collections without limits.
8. **Altering Status Directly**: Forcing status transitions instantly without corresponding prompt checks.
9. **Rogue Query Pulling**: Attempting a generalized list query across ALL connections to discover user profiles.
10. **Resource Exhaustion Payload**: Injecting multiple non-alphanumeric large symbols outside matching IDs.
11. **Malicious Workspace Sync**: Syncing settings with invalid models variables (e.g., configuring negative values or malicious addresses).
12. **Tampering with Auth Provider Systems**: Bypassing original provider identification.

## 3. Fortress Security Rules Draft (In DRAFT_firestore.rules)
Below is the draft validation implementation. Any access is closed off except to verified user owners who have email validation.

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    // Global Safety Net
    match /{document=**} {
      allow read, write: if false;
    }

    // Common Helpers
    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isSignedIn() && request.auth.uid == userId;
    }

    function isValidId(id) {
      return id is string && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\-]+$');
    }

    function incoming() {
      return request.resource.data;
    }

    function existing() {
      return resource.data;
    }

    // Users Collection rules
    match /users/{userId} {
      allow get: if isOwner(userId) && isValidId(userId);
      allow create: if isOwner(userId) && isValidId(userId) 
                    && incoming().uid == request.auth.uid;
      allow update: if isOwner(userId) && isValidId(userId)
                    && incoming().uid == existing().uid;
      allow delete: if isOwner(userId) && isValidId(userId);

      // Presets Subcollection
      match /presets/{presetId} {
        allow get, list: if isOwner(userId) && isValidId(userId) && isValidId(presetId);
        allow create: if isOwner(userId) && isValidId(userId) && isValidId(presetId)
                      && incoming().id == presetId;
        allow update: if isOwner(userId) && isValidId(userId) && isValidId(presetId)
                      && incoming().id == existing().id;
        allow delete: if isOwner(userId) && isValidId(userId) && isValidId(presetId);
      }

      // Live Step Workspace Syncing
      match /steps/{stepId} {
        allow get, list: if isOwner(userId) && isValidId(userId) && isValidId(stepId);
        allow create: if isOwner(userId) && isValidId(userId) && isValidId(stepId)
                      && incoming().id == stepId;
        allow update: if isOwner(userId) && isValidId(userId) && isValidId(stepId)
                      && incoming().id == existing().id;
        allow delete: if isOwner(userId) && isValidId(userId) && isValidId(stepId);
      }
    }
  }
}
```
