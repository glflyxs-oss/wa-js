const path = require('path');
const webpack = require('webpack');
const TerserPlugin = require('terser-webpack-plugin');
const packageJSON = require('./package.json');

module.exports = (env, argv) => {
  const isDevelopment = argv.mode === 'development';
  const isWinSms = env?.winSms === true;
  return {
    entry: isWinSms ? './src/win-sms.ts' : './src/index.ts',
    mode: isDevelopment ? 'development' : 'production',
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          // Win SMS 仅编译入口依赖，注入脚本无需类型声明文件。
          use: isWinSms
            ? {
                loader: 'ts-loader',
                options: {
                  onlyCompileBundledFiles: true,
                  compilerOptions: { declaration: false },
                },
              }
            : 'ts-loader',
          exclude: /node_modules/,
        },
      ],
    },
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      fallback: {
        fs: false,
      },
    },
    output: {
      filename: isWinSms ? 'wppconnect-wa-win-sms.js' : 'wppconnect-wa.js',
      path: path.resolve(__dirname, 'dist'),
      // Win SMS 从本地注入单个脚本，异步模块也必须打进同一个包。
      ...(isWinSms ? { asyncChunks: false } : {}),
      library: {
        name: 'WPP',
        type: 'global',
      },
    },
    ...(!isDevelopment ? { optimization: {
      minimize: true,
      minimizer: [
        new TerserPlugin({
          terserOptions: {
            format: {
              comments:(astNode, comment) => /wa-js v/.test(comment.value),
            },
          },
          extractComments: true,
        }),
      ],
    } } : {})
    ,
    plugins: [
      new webpack.ProvidePlugin({
        Buffer: ['buffer', 'Buffer'],
      }),
      new webpack.DefinePlugin({
        __VERSION__: `'${packageJSON.version}'`,
        __SUPPORTED_WHATSAPP_WEB__: `'${packageJSON.engines['whatsapp-web']}'`,
        // Gates src/dev, webpack drops the require and the module when false
        __DEV__: JSON.stringify(isDevelopment),
      }),
      new webpack.BannerPlugin({
        banner: `/*! wppconnect-team/wa-js v${packageJSON.version} */\n`,
        entryOnly: true,
        raw: true
      })
    ],
  };
};
