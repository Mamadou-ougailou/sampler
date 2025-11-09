First run the server to enable CORS
```bash
cd server
npm install
npm run dev
```

Then open `frontend/index.html` in your browser.
Make sure the server is running in the background to avoid CORS issues.
You can also use a simple HTTP server to serve the files, for example using `live-server` or `http-server` npm packages.