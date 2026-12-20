const renderDemo = process.env.NEXT_PUBLIC_RENDER_DEMO === "1";

export default {
  experimental: { cpus: 2 },
  ...(renderDemo
    ? { output: "export" }
    : {
        output: "standalone",
        async rewrites() {
          return [{ source: "/api/:path*", destination: "http://api:8000/api/:path*" }];
        },
      }),
};
