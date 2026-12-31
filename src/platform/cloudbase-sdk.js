// CloudBase JS SDK 包装模块：单独成文件后按需动态 import，打包出的 chunk 名正常（./cloudbase-sdk-[hash].js），
// 避免直接 dynamic import('@cloudbase/js-sdk') 时 chunk 名以 ".." 开头导致 H5 模块解析失败。
import cloudbase from '@cloudbase/js-sdk';

export default cloudbase;
