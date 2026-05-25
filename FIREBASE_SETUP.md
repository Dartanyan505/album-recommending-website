# Firebase Setup

Firebase project status:

- Project id: `umut-albums-app`
- Display name: `Umut`
- Web app: `albums-web`
- Hosting URL: `https://umut-albums-app.web.app`
- Firestore database: created in `eur3`
- Firestore rules: deployed
- Hosting: deployed

Blocked until billing is enabled:

- Cloud Functions deploy
- Secret Manager secrets
- Firebase Storage bucket/rules
- Storage-backed album seed

Enable Blaze billing here:

```text
https://console.firebase.google.com/project/umut-albums-app/usage/details
```

After billing is enabled, run:

```bash
npm install
cd functions
npm install
cd ..

firebase functions:secrets:set ADMIN_PASSWORD --project umut-albums-app
firebase functions:secrets:set SESSION_SECRET --project umut-albums-app
firebase deploy --project umut-albums-app
```

GitHub to Firebase deploy:

- Workflow file: `.github/workflows/firebase-deploy.yml`
- Trigger: every push to `main`
- Required GitHub repository secret: `FIREBASE_SERVICE_ACCOUNT_UMUT_ALBUMS_APP`
- Secret value: a Firebase/GCP service account JSON key with permissions to deploy Hosting, Firestore rules, Storage rules, and Functions.

Create a service account key locally after billing/API setup, then add its full JSON content to the GitHub repo secret above. Do not commit the JSON file; `.gitignore` excludes service account files.

Then seed the current local albums into Firestore and Storage with a service account:

```bash
$env:FIREBASE_PROJECT_ID="umut-albums-app"
$env:FIREBASE_STORAGE_BUCKET="umut-albums-app.firebasestorage.app"
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\service-account.json"
npm run seed
```

The public site reads Firestore directly. Admin mutations go through Cloud Functions only.
