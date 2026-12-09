declare namespace Cloudflare {
  interface Exports {
    default: { fetch(req: Request): Promise<Response> };
  }
}

