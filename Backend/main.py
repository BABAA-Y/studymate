import os
import re
import asyncio
import certifi
import dns.resolver
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import Optional, List
from fastapi import FastAPI, APIRouter, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import ServerSelectionTimeoutError, AutoReconnect
from pydantic import BaseModel, Field
from bson import ObjectId
from dotenv import load_dotenv

# Use reliable public DNS resolvers to prevent local router (192.168.1.1) timeouts on MongoDB SRV records
try:
    dns.resolver.default_resolver = dns.resolver.Resolver(configure=False)
    dns.resolver.default_resolver.nameservers = ['8.8.8.8', '1.1.1.1']
except Exception:
    pass

load_dotenv()

# MongoDB connection variables
MONGODB_URL = re.sub(r"\s+", "", os.getenv("MONGODB_URL", ""))
DATABASE_NAME = re.sub(r"\s+", "", os.getenv("DATABASE_NAME", "studymate")) or "studymate"

# Global database connection objects
db_client = None
db = None
db_connected = False
last_db_error = None
_client_loop = None

def get_database():
    global db_client, db, _client_loop
    if not MONGODB_URL:
        return None
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
    if db_client is None or _client_loop is not loop:
        db_client = AsyncIOMotorClient(
            MONGODB_URL,
            tlsCAFile=certifi.where(),
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000
        )
        db = db_client[DATABASE_NAME]
        _client_loop = loop
    return db

def get_db_or_503():
    database = get_database()
    if database is None:
        raise HTTPException(status_code=503, detail="Database not configured (MONGODB_URL missing)")
    return database

async def check_db_connection() -> bool:
    global db_connected, last_db_error
    database = get_database()
    if database is None:
        db_connected = False
        last_db_error = "MONGODB_URL is empty or not set"
        return False
    try:
        await asyncio.wait_for(db_client.admin.command('ping'), timeout=4.0)
        db_connected = True
        last_db_error = None
        return True
    except Exception as err:
        db_connected = False
        last_db_error = f"{type(err).__name__}: {err}"
        print(f"[WARNING] MongoDB Atlas Cloud is currently unreachable: {err}")
        return False

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Connecting to MongoDB Atlas...")
    if await check_db_connection():
        print("[OK] Connected to MongoDB Atlas Cloud!")
    else:
        print("[INFO] Server is running in resilient mode. Database calls will retry on availability.")
    yield
    if db_client:
        db_client.close()
        print("MongoDB connection closed.")

app = FastAPI(title="Study Mate API", lifespan=lifespan)

# Allow requests from React frontend (local and production)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(ServerSelectionTimeoutError)
@app.exception_handler(AutoReconnect)
async def mongo_exception_handler(request, exc):
    return JSONResponse(
        status_code=503,
        content={
            "error": "Database unreachable",
            "detail": "MongoDB Atlas connection timed out. Ensure your public IP is whitelisted (0.0.0.0/0) in Atlas Network Access."
        }
    )

# ==========================================
# DATA MODELS & HELPERS
# ==========================================

# 1. TASKS
class TaskModel(BaseModel):
    title: str = Field(..., min_length=1)
    subject: str = "General"
    priority: str = "Medium"
    dueDate: Optional[str] = None
    completed: bool = False

class TaskUpdateModel(BaseModel):
    title: Optional[str] = None
    subject: Optional[str] = None
    priority: Optional[str] = None
    dueDate: Optional[str] = None
    completed: Optional[bool] = None

def task_helper(task) -> dict:
    return {
        "id": str(task["_id"]),
        "title": task.get("title", ""),
        "subject": task.get("subject", "General"),
        "priority": task.get("priority", "Medium"),
        "dueDate": task.get("dueDate"),
        "completed": task.get("completed", False),
    }

# 2. NOTES
class NoteModel(BaseModel):
    title: str = Field(..., min_length=1)
    subject: str = "General"
    content: str = ""

class NoteUpdateModel(BaseModel):
    title: Optional[str] = None
    subject: Optional[str] = None
    content: Optional[str] = None

def note_helper(note) -> dict:
    return {
        "id": str(note["_id"]),
        "title": note.get("title", ""),
        "subject": note.get("subject", "General"),
        "content": note.get("content", ""),
    }

# 3. SUBJECTS
class SubjectModel(BaseModel):
    name: str = Field(..., min_length=1)
    tasks: int = 0
    progress: int = 0
    difficulty: str = "Medium"
    examDate: Optional[str] = None

class SubjectUpdateModel(BaseModel):
    name: Optional[str] = None
    tasks: Optional[int] = None
    progress: Optional[int] = None
    difficulty: Optional[str] = None
    examDate: Optional[str] = None

def subject_helper(subject) -> dict:
    return {
        "id": str(subject["_id"]),
        "name": subject.get("name", ""),
        "tasks": subject.get("tasks", 0),
        "progress": subject.get("progress", 0),
        "difficulty": subject.get("difficulty", "Medium"),
        "examDate": subject.get("examDate"),
    }

# 4. SCHEDULE
class ScheduleModel(BaseModel):
    title: str = Field(..., min_length=1)
    subject: str = "General"
    date: str
    startTime: str
    endTime: str
    completed: bool = False
    isGenerated: bool = False

class ScheduleUpdateModel(BaseModel):
    title: Optional[str] = None
    subject: Optional[str] = None
    date: Optional[str] = None
    startTime: Optional[str] = None
    endTime: Optional[str] = None
    completed: Optional[bool] = None
    isGenerated: Optional[bool] = None

class ScheduleBulkModel(BaseModel):
    items: List[ScheduleModel]
    replaceDates: Optional[List[str]] = None

def schedule_helper(item) -> dict:
    return {
        "id": str(item["_id"]),
        "title": item.get("title", ""),
        "subject": item.get("subject", "General"),
        "date": item.get("date", ""),
        "startTime": item.get("startTime", ""),
        "endTime": item.get("endTime", ""),
        "completed": item.get("completed", False),
        "isGenerated": item.get("isGenerated", False),
    }

# 5. FEEDBACK
class FeedbackModel(BaseModel):
    name: str = "Anonymous"
    email: str = "Not provided"
    type: str = "General Feedback"
    message: str = Field(..., min_length=1)

def feedback_helper(item) -> dict:
    created = item.get("createdAt")
    created_str = created.isoformat() if isinstance(created, datetime) else str(created or "")
    return {
        "id": str(item["_id"]),
        "name": item.get("name", "Anonymous"),
        "email": item.get("email", "Not provided"),
        "type": item.get("type", "General Feedback"),
        "message": item.get("message", ""),
        "createdAt": created_str,
    }

# ==========================================
# ROUTER (Mounted on / and /api)
# ==========================================
api_router = APIRouter()

# --- System & Health ---
@api_router.get("/health", tags=["System"])
async def health_check():
    connected = await check_db_connection()
    res = {
        "status": "healthy",
        "database": "connected" if connected else "disconnected (offline mode)",
    }
    if not connected and last_db_error:
        res["detail"] = last_db_error
    return res

@api_router.delete("/reset", tags=["System"])
async def reset_all_data():
    database = get_db_or_503()
    for col in ["tasks", "notes", "subjects", "schedule", "sessions", "feedbacks"]:
        await database[col].delete_many({})
    return {"message": "All backend data wiped successfully"}

# --- 1. TASKS ---
@api_router.get("/tasks", tags=["Tasks"])
async def get_tasks():
    database = get_db_or_503()
    tasks = []
    cursor = database["tasks"].find().sort("createdAt", -1)
    async for document in cursor:
        tasks.append(task_helper(document))
    return tasks

@api_router.post("/tasks", status_code=status.HTTP_201_CREATED, tags=["Tasks"])
async def create_task(task: TaskModel):
    database = get_db_or_503()
    task_dict = task.model_dump()
    task_dict["createdAt"] = datetime.now(timezone.utc)
    result = await database["tasks"].insert_one(task_dict)
    created = await database["tasks"].find_one({"_id": result.inserted_id})
    return task_helper(created)

@api_router.put("/tasks/{task_id}", tags=["Tasks"])
async def update_task(task_id: str, updates: TaskUpdateModel):
    database = get_db_or_503()
    if not ObjectId.is_valid(task_id):
        raise HTTPException(status_code=400, detail="Invalid Task ID")
    update_data = {k: v for k, v in updates.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields provided for update")
    result = await database["tasks"].update_one(
        {"_id": ObjectId(task_id)},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Task not found")
    updated = await database["tasks"].find_one({"_id": ObjectId(task_id)})
    return task_helper(updated)

@api_router.patch("/tasks/{task_id}/toggle", tags=["Tasks"])
async def toggle_task(task_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(task_id):
        raise HTTPException(status_code=400, detail="Invalid Task ID")
    task = await database["tasks"].find_one({"_id": ObjectId(task_id)})
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    new_status = not task.get("completed", False)
    await database["tasks"].update_one(
        {"_id": ObjectId(task_id)},
        {"$set": {"completed": new_status}}
    )
    return {"id": task_id, "completed": new_status}

@api_router.delete("/tasks/{task_id}", tags=["Tasks"])
async def delete_task(task_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(task_id):
        raise HTTPException(status_code=400, detail="Invalid Task ID")
    result = await database["tasks"].delete_one({"_id": ObjectId(task_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Task not found")
    return {"message": "Task deleted successfully", "id": task_id}

# --- 2. NOTES ---
@api_router.get("/notes", tags=["Notes"])
async def get_notes():
    database = get_db_or_503()
    notes = []
    cursor = database["notes"].find().sort("createdAt", -1)
    async for document in cursor:
        notes.append(note_helper(document))
    return notes

@api_router.post("/notes", status_code=status.HTTP_201_CREATED, tags=["Notes"])
async def create_note(note: NoteModel):
    database = get_db_or_503()
    note_dict = note.model_dump()
    note_dict["createdAt"] = datetime.now(timezone.utc)
    result = await database["notes"].insert_one(note_dict)
    created = await database["notes"].find_one({"_id": result.inserted_id})
    return note_helper(created)

@api_router.put("/notes/{note_id}", tags=["Notes"])
async def update_note(note_id: str, updates: NoteUpdateModel):
    database = get_db_or_503()
    if not ObjectId.is_valid(note_id):
        raise HTTPException(status_code=400, detail="Invalid Note ID")
    update_data = {k: v for k, v in updates.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields provided for update")
    result = await database["notes"].update_one(
        {"_id": ObjectId(note_id)},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Note not found")
    updated = await database["notes"].find_one({"_id": ObjectId(note_id)})
    return note_helper(updated)

@api_router.delete("/notes/{note_id}", tags=["Notes"])
async def delete_note(note_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(note_id):
        raise HTTPException(status_code=400, detail="Invalid Note ID")
    result = await database["notes"].delete_one({"_id": ObjectId(note_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"message": "Note deleted successfully", "id": note_id}

# --- 3. SUBJECTS ---
@api_router.get("/subjects", tags=["Subjects"])
async def get_subjects():
    database = get_db_or_503()
    subjects = []
    cursor = database["subjects"].find().sort("createdAt", 1)
    async for document in cursor:
        subjects.append(subject_helper(document))
    return subjects

@api_router.post("/subjects", status_code=status.HTTP_201_CREATED, tags=["Subjects"])
async def create_subject(subject: SubjectModel):
    database = get_db_or_503()
    sub_dict = subject.model_dump()
    sub_dict["createdAt"] = datetime.now(timezone.utc)
    result = await database["subjects"].insert_one(sub_dict)
    created = await database["subjects"].find_one({"_id": result.inserted_id})
    return subject_helper(created)

@api_router.put("/subjects/{subject_id}", tags=["Subjects"])
async def update_subject(subject_id: str, updates: SubjectUpdateModel):
    database = get_db_or_503()
    if not ObjectId.is_valid(subject_id):
        raise HTTPException(status_code=400, detail="Invalid Subject ID")
    update_data = {k: v for k, v in updates.model_dump(exclude_unset=True).items()}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields provided for update")
    result = await database["subjects"].update_one(
        {"_id": ObjectId(subject_id)},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Subject not found")
    updated = await database["subjects"].find_one({"_id": ObjectId(subject_id)})
    return subject_helper(updated)

@api_router.delete("/subjects/{subject_id}", tags=["Subjects"])
async def delete_subject(subject_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(subject_id):
        raise HTTPException(status_code=400, detail="Invalid Subject ID")
    result = await database["subjects"].delete_one({"_id": ObjectId(subject_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Subject not found")
    return {"message": "Subject deleted successfully", "id": subject_id}

# --- 4. SCHEDULE ---
@api_router.get("/schedule", tags=["Schedule"])
async def get_schedule():
    database = get_db_or_503()
    schedule = []
    cursor = database["schedule"].find().sort("date", 1)
    async for document in cursor:
        schedule.append(schedule_helper(document))
    return schedule

@api_router.post("/schedule", status_code=status.HTTP_201_CREATED, tags=["Schedule"])
async def create_schedule(item: ScheduleModel):
    database = get_db_or_503()
    item_dict = item.model_dump()
    item_dict["createdAt"] = datetime.now(timezone.utc)
    result = await database["schedule"].insert_one(item_dict)
    created = await database["schedule"].find_one({"_id": result.inserted_id})
    return schedule_helper(created)

@api_router.post("/schedule/bulk", status_code=status.HTTP_201_CREATED, tags=["Schedule"])
async def create_schedule_bulk(payload: ScheduleBulkModel):
    database = get_db_or_503()
    if payload.replaceDates:
        await database["schedule"].delete_many({"date": {"$in": payload.replaceDates}})
    if not payload.items:
        return []
    now = datetime.now(timezone.utc)
    docs = []
    for item in payload.items:
        doc = item.model_dump()
        doc["createdAt"] = now
        docs.append(doc)
    result = await database["schedule"].insert_many(docs)
    created_docs = []
    cursor = database["schedule"].find({"_id": {"$in": result.inserted_ids}}).sort("date", 1)
    async for doc in cursor:
        created_docs.append(schedule_helper(doc))
    return created_docs

@api_router.patch("/schedule/{schedule_id}/toggle", tags=["Schedule"])
async def toggle_schedule(schedule_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=400, detail="Invalid Schedule ID")
    item = await database["schedule"].find_one({"_id": ObjectId(schedule_id)})
    if not item:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    new_status = not item.get("completed", False)
    await database["schedule"].update_one(
        {"_id": ObjectId(schedule_id)},
        {"$set": {"completed": new_status}}
    )
    return {"id": schedule_id, "completed": new_status}

@api_router.put("/schedule/{schedule_id}", tags=["Schedule"])
async def update_schedule(schedule_id: str, updates: ScheduleUpdateModel):
    database = get_db_or_503()
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=400, detail="Invalid Schedule ID")
    update_data = {k: v for k, v in updates.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields provided for update")
    result = await database["schedule"].update_one(
        {"_id": ObjectId(schedule_id)},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    updated = await database["schedule"].find_one({"_id": ObjectId(schedule_id)})
    return schedule_helper(updated)

@api_router.delete("/schedule/{schedule_id}", tags=["Schedule"])
async def delete_schedule(schedule_id: str):
    database = get_db_or_503()
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=400, detail="Invalid Schedule ID")
    result = await database["schedule"].delete_one({"_id": ObjectId(schedule_id)})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    return {"message": "Schedule entry deleted successfully", "id": schedule_id}

# --- 5. STUDY SESSIONS ---
@api_router.get("/sessions", tags=["Sessions"])
async def get_sessions_count():
    database = get_db_or_503()
    count = await database["sessions"].count_documents({})
    return {"sessions": count}

@api_router.post("/sessions", status_code=status.HTTP_201_CREATED, tags=["Sessions"])
async def record_session():
    database = get_db_or_503()
    new_session = {"completedAt": datetime.now(timezone.utc)}
    await database["sessions"].insert_one(new_session)
    count = await database["sessions"].count_documents({})
    return {"sessions": count, "message": "Session recorded successfully"}

# --- 6. FEEDBACK ---
@api_router.get("/feedback", tags=["Feedback"])
async def get_feedback():
    database = get_db_or_503()
    feedbacks = []
    cursor = database["feedbacks"].find().sort("createdAt", -1)
    async for document in cursor:
        feedbacks.append(feedback_helper(document))
    return feedbacks

@api_router.post("/feedback", status_code=status.HTTP_201_CREATED, tags=["Feedback"])
async def create_feedback(item: FeedbackModel):
    database = get_db_or_503()
    item_dict = item.model_dump()
    item_dict["createdAt"] = datetime.now(timezone.utc)
    result = await database["feedbacks"].insert_one(item_dict)
    created = await database["feedbacks"].find_one({"_id": result.inserted_id})
    return feedback_helper(created)

# Mount router on both /api (standard) and / (fallback for VITE_API_URL pointing to domain root)
app.include_router(api_router, prefix="/api")
app.include_router(api_router)

@app.get("/", tags=["System"])
async def root():
    connected = await check_db_connection()
    return {
        "status": "online",
        "system": "Study Mate API",
        "database": "MongoDB Atlas Cloud",
        "database_connected": connected,
        "docs": "/docs"
    }