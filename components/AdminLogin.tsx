"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { STORE } from "@/lib/config";

export default function AdminLogin({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Introduce la contraseña.");
      return;
    }
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatus("error");
        setError(data.error ?? "No se pudo iniciar sesión.");
        return;
      }
      router.refresh();
    } catch {
      setStatus("error");
      setError("Error de red. Inténtalo de nuevo.");
    }
  };

  return (
    <div className="admin-login-wrap">
      <form className="admin-login-card" onSubmit={submit}>
        <div className="admin-login-art">
          <Image
            src="/images/kat-services-logo.png"
            alt={`${STORE.name} logo`}
            width={64}
            height={64}
          />
        </div>
        <div className="admin-kicker">PANEL PRIVADO</div>
        <h1 className="admin-login-title">Administración</h1>
        <p className="admin-login-sub">
          Gestiona pedidos, fotos y reseñas de {STORE.name}.
        </p>

        {!configured && (
          <div className="order-status error">
            Falta configurar la variable de entorno <code>ADMIN_PASSWORD</code>{" "}
            en este despliegue.
          </div>
        )}

        <div className="form-field" style={{ marginTop: 18 }}>
          <label className="field-label" htmlFor="admin-password">
            Contraseña
          </label>
          <input
            id="admin-password"
            type="password"
            className="text-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoFocus
          />
        </div>

        {error && (
          <div className="order-status error" role="alert">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: "100%", justifyContent: "center", marginTop: 12 }}
          disabled={status === "loading" || !configured}
        >
          {status === "loading" ? "Entrando..." : "Entrar"}
        </button>

        <Link href="/" className="admin-login-back">
          ← Volver a la tienda
        </Link>
      </form>
    </div>
  );
}
