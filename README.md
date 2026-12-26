# Jay's Garage

Jay's Garage is a small, self-hosted app for keeping a personal list of vehicles and their maintenance history. Add a vehicle using its model year, manufacturer, and model, then record service dates, odometer readings in kilometres, oil type and brand, work performed, and notes.

## Run with Docker

1. Install Docker with Docker Compose.
2. From this directory, run:

   ```sh
   docker compose up --build -d
   ```

3. Open [http://localhost:3000](http://localhost:3000).

The app stores its SQLite database in a named Docker volume (`garage-data`), so the data persists across container restarts and rebuilds. To use another host port, create a `.env` file containing, for example, `PORT=8080`, then open `http://localhost:8080`.

To stop the app while preserving data, run `docker compose down`. To permanently remove the saved garage, remove the volume with `docker compose down --volumes`.

## Run locally

Requires Node.js 22.5 or later.

```sh
npm start
```

By default, the database is created in `./data/garage.sqlite`. Set `PORT` or `DATA_DIR` to override the defaults. Run the tests with `npm test`.

## Privacy

This app has no user accounts and is intended for a trusted, private network. Do not expose it directly to the public internet; use appropriate network controls and authentication if remote access is needed. Vehicle information and maintenance notes are stored in the mounted SQLite volume.
