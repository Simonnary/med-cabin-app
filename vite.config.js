import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'

// H5 本地开发（localhost）时，浏览器直连第三方大模型 / PubMed / CloudBase 网关会被 CORS 拦截；
// 这里为已知上游域名配置 devServer 代理，平台层 wx-shim.js 会把 `https://<host>/path` 改写成 `/__proxy/<host>/path`。
// 打包出来的 APP（native WebView）不经过 devServer，直接请求上游。
const PROXY_HOSTS = [
  'api.deepseek.com',
  'ark.cn-beijing.volces.com',
  'open.bigmodel.cn',
  'eutils.ncbi.nlm.nih.gov',
  'med-cabin-d4ge2uvfy41e2e806.api.tcloudbasegateway.com',
]

const proxy = {}
for (const host of PROXY_HOSTS) {
  proxy['/__proxy/' + host] = {
    target: 'https://' + host,
    changeOrigin: true,
    secure: true,
    rewrite: (p) => p.replace(new RegExp('^/__proxy/' + host.replace(/\./g, '\\.')), ''),
  }
}

export default defineConfig({
  plugins: [uni()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy,
  },
})
