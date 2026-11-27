"""Local demo runner: starts the HealthGrid API with an in-memory MongoDB.

The original server expects a MongoDB instance at MONGO_URL. For a local
preview without installing a database server, this shim swaps Motor's client
for mongomock_motor before importing the FastAPI app. All seed data is created
on startup exactly as in the real deployment.
"""
import motor.motor_asyncio
from mongomock_motor import AsyncMongoMockClient

motor.motor_asyncio.AsyncIOMotorClient = AsyncMongoMockClient

import server  # noqa: E402
import uvicorn  # noqa: E402

if __name__ == "__main__":
    uvicorn.run(server.app, host="0.0.0.0", port=8001, log_level="info")
