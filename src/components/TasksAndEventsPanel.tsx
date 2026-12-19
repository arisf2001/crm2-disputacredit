"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCircle2, Clock, Plus, CheckCheck } from "lucide-react";

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  type: string;
  status: string;
  dueDate: string;
  client?: { id: string; fullName: string } | null;
  assignee?: { id: string; name: string } | null;
}

interface EventNotification {
  id: string;
  eventType: string;
  title: string;
  body: string | null;
  readAt: string | null;
  createdAt: string;
}

export function TasksAndEventsPanel({
  events,
  onMarkAllRead,
  onToast,
}: {
  events: EventNotification[];
  onMarkAllRead: () => void;
  onToast: (m: string) => void;
}) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [newDue, setNewDue] = useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 10);
  });

  async function loadTasks() {
    const res = await fetch("/api/tasks");
    if (res.ok) {
      const data = await res.json();
      setTasks(data.tasks || []);
    }
  }

  useEffect(() => {
    loadTasks();
  }, []);

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: newTitle.trim(), dueDate: newDue }),
    });
    if (res.ok) {
      setNewTitle("");
      onToast("Tarea creada");
      loadTasks();
    }
  }

  async function toggleTask(t: TaskItem) {
    const nextStatus = t.status === "DONE" ? "OPEN" : "DONE";
    const res = await fetch(`/api/tasks/${t.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      onToast(nextStatus === "DONE" ? "Tarea completada" : "Tarea reabierta");
      loadTasks();
    }
  }

  const now = Date.now();
  const unread = events.filter((e) => !e.readAt).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
      {/* Event Notification Center (Área E1) */}
      <div className="crm-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
              Centro de notificaciones ({unread} sin leer)
            </h3>
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="crm-btn-secondary text-xs py-1 px-2.5"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Marcar leídas
            </button>
          )}
        </div>
        {events.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">Sin eventos recientes.</div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {events.map((ev) => (
              <div
                key={ev.id}
                className={`rounded-xl border p-3 text-xs ${
                  ev.readAt
                    ? "border-slate-100 dark:border-slate-800 opacity-75"
                    : "border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0F172A] dark:text-white">
                    {ev.title}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(ev.createdAt).toLocaleDateString("es-ES")}
                  </span>
                </div>
                {ev.body && (
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{ev.body}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Automatic & Manual Tasks (Área E2) */}
      <div className="crm-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
            Tareas de seguimiento ({tasks.filter((t) => t.status !== "DONE").length} activas)
          </h3>
        </div>

        <form onSubmit={createTask} className="flex gap-2">
          <input
            className="crm-input text-xs flex-1"
            placeholder="Nueva tarea de seguimiento..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <input
            type="date"
            className="crm-input text-xs w-36"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
          />
          <button type="submit" className="crm-btn-primary text-xs px-3">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </form>

        {tasks.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">Sin tareas registradas.</div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {tasks.map((t) => {
              const overdue = t.status !== "DONE" && new Date(t.dueDate).getTime() < now;
              return (
                <div
                  key={t.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                    overdue
                      ? "border-red-200 dark:border-red-900 bg-red-50/40 dark:bg-red-950/20"
                      : "border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`font-semibold ${
                        t.status === "DONE"
                          ? "line-through text-slate-400"
                          : "text-[#0F172A] dark:text-white"
                      }`}
                    >
                      {t.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Vence: {new Date(t.dueDate).toLocaleDateString("es-ES")}
                      {overdue ? " · VENCIDA" : ""}
                      {t.assignee ? ` · ${t.assignee.name}` : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleTask(t)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      t.status === "DONE"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-100"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                    {t.status === "DONE" ? "Hecha" : "Completar"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
