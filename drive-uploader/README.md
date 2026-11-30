# Manhwa video Drive uploader

This is a standalone Windows program. It watches `C:\Users\Admin\Desktop\Manhwa Automation\output`, waits until each MP4 stops changing, then uploads it to the Google Drive folder selected by the user (folder ID `1AAiNI7T_fZT4DusmpyoyO9HJiinR-ThV`). It also checks existing MP4s when it starts. Upload state and logs are stored under `%LOCALAPPDATA%\ManhwaVideoUploader`.

## One-time Google setup

Google requires an OAuth client credential for the uploader. The credential file and the user's authorization token stay on this PC and are not included with the program.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable **Google Drive API** for the project.
3. Configure **Google Auth Platform**. Set the audience to **External** and add the Google account that owns the destination folder as a test user.
4. Create an OAuth client with application type **Desktop app**. Download its JSON file.
5. Put that file in this folder and name it `client_secret.json`.
6. Double-click **Start Uploader.cmd**. A browser window opens for Google sign-in and consent. Sign in to the account that can write into the destination folder.

The program uses the Drive scope to write into the existing folder. Google may show an unverified-app warning while this personal OAuth app is in Testing. Continue only if the consent page identifies the OAuth app you created. While an external OAuth app is in Testing, Google may expire its grants after seven days; if that happens, start the uploader again and authorize it again.

## Running

Leave the command window open while you want uploads to run. It polls every few seconds and waits for file size and modification time to remain stable before uploading. If an upload fails, it retries. Press Ctrl+C to stop it. To start it automatically when you sign in to Windows, create a shortcut to `Start Uploader.cmd` in the Windows Startup folder.

Check `%LOCALAPPDATA%\ManhwaVideoUploader\uploader.log` for upload status. Replacing an already-uploaded MP4 in the output folder causes the new file version to upload as another Drive file.
