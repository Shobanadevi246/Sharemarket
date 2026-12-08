<<<<<<< HEAD
# Gold Doctor Tamil

A Tamil trading education portal built with HTML, CSS, JavaScript, Node.js, and PostgreSQL. Users submit an access request, and an admin approves it before the videos become available.

Admin page: `https://your-site-url/admin-login.html`

Set your own `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `USER_USERNAME`, and `USER_PASSWORD` in Render before publishing the site.

## Deploy to Render

1. Create a GitHub repository and upload the project files. Keep `server.js` and `render.yaml` at the repository root.
2. Create a free PostgreSQL project on Neon and copy its pooled connection string (include `sslmode=require`).
3. In the Render dashboard, choose **New** > **Blueprint** and select the repository.
4. Review the service and choose **Apply**. The Blueprint prompts for `DATABASE_URL` and login credentials; use the Neon connection string for `DATABASE_URL`.
5. Open the URL provided by Render.

The Blueprint creates only a Render web service. PostgreSQL is hosted on Neon, so the app does not use Render's 30-day free database.

## Video setup

1. Share the Google Drive folder and videos with **Anyone with the link – Viewer**.
2. Include a lesson number in each video filename, such as `Gold MTF - 01.mp4`, `NASDAQ MTF - 2.mp4`, and `Order Flow - 10.mp4`.
3. Sign in as admin and open **Manage videos**.
4. Select **Load from Drive folder**. Videos are ordered by the lesson number in the filename.
5. If automatic loading does not work, paste each Google Drive video link in lesson order and select **Save videos**.

## How access works

- On a user's first login, the portal creates a pending request.
- The admin can accept or reject the request from the dashboard.
- Approved users can return with the same mobile number and email address to watch videos.
- The admin can block access or delete a user from the dashboard.

## Notes

- Free Render web services can sleep after a period of inactivity, so the first request after sleep may take longer.
- Approved users can share Google Drive video links outside the portal. For stronger video access control, use private video hosting.
- User identity is based on the shared username and password plus the user's mobile number and email address. There is no one-time password verification.
- Set all four login variables in Render's environment settings. Keep credentials and the Neon connection string private; do not commit them to the repository.

## Run locally

For a local preview without installing PostgreSQL:

```powershell
npm install
npm start
```

Open `http://localhost:1098`. Local data is stored in `data.json` and persists across restarts. This file is ignored by Git and should not be uploaded to the repository.

To use PostgreSQL locally, set `DATABASE_URL` before starting the server:

```powershell
$env:DATABASE_URL = "postgres://USER:PASS@localhost:5432/DBNAME"
npm start
```

Set the `PORT` environment variable to use a different port.
=======
# Sharemarket
>>>>>>> f170fb610a1395f2335b8b4263a662786a0ff09f
