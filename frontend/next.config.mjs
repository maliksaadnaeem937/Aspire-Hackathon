export default {output:'standalone',experimental:{cpus:2},async rewrites(){return [{source:'/api/:path*',destination:'http://api:8000/api/:path*'}]}}
