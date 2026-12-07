interface Env {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  APP_VERSION?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health" || url.pathname === "/api/health") {
      return Response.json(
        {
          status: "healthy",
          name: "PBX Discovery",
          version: env.APP_VERSION || "0.1.0-preview1"
        },
        {
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
          }
        }
      );
    }

    return env.ASSETS.fetch(request);
  }
};