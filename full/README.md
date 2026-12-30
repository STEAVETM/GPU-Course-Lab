# GPU 课程完整答题系统

在 full 目录使用 Python 3.11+ 和 Node.js 24。准备兼容 OpenAI 的本地服务，须提供 /v1/models 和流式 /v1/chat/completions。示例地址和模型名按实际环境调整，模型名子串应唯一。问题和选中资料会传给该端点，请使用可信服务。

    python build.py
    node tools/megabank/ink_cuda/test-calc.js
    python tools/exam330/serve.py http://127.0.0.1:8000 inkling

访问 http://127.0.0.1:19884/exam.html 。初次构建可直接用关键词检索。exam.template.html 包含词法与向量排序、例题方法提取、工具路由、多轮回传、重复检测、原生工具调用与思考显示。提示模板针对 Inkling 优化。安装 Playwright 与 Edge 后运行 node smoke.js 可执行模拟 SSE 页面测试。

## 向量检索

准备 [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small/tree/614241f622f53c4eeff9890bdc4f31cfecc418b3) 的 tokenizer.json 和 onnx/model.onnx，直接放在 output/models/e5 下。要求导出 last_hidden_state 并支持 token_type_ids。

    python -m pip install numpy tokenizers onnxruntime
    python build.py --vectors
    python encoder.py check
    python tools/exam330/serve.py http://127.0.0.1:8000 inkling

构建和查询使用同一 CPU 编码器、passage/query 前缀、掩码平均与 L2 归一化。19885 提供本地查询。语料变更后须重建向量。模型、原页和工具环境影响结果，上层历史成绩不能直接用于本构建。

## 资料和题库

corpus 中 JSONL 每行一条。上层数据、测试卷及本目录有重复视图，不能直接累加。盲测前须独立查重，再重建检索库。构建不读取上层 testsuites 的答案文件。

|文件|内容|
|---|---|
|atlas|1,422 张幻灯片的主题、总结、详解与关联题号，文件顺序对应幻灯片序号|
|megaNotes|977 条补充笔记|
|megaRows|3,200 道诊断题，保留选项、参考答案、解析或评分点，字段依题型而异|
|original、plus、books|1,000 道原创题、252 道综合与拓展题、82 条教材延伸|
|bank、freshBank|195 条复核问答、30 道补充题|
|DB、CANN、inkSource|章节及术语映射、30 张 CANN 自编卡片、MIT 代码卡及出处|

默认以研读笔记构建检索。若有权使用课程文件，可在 output/pages.json 提供顺序完全一致的 1,422 个字符串。预览图用 output/pdf/预览/0001.webp 至 1422.webp，PDF 文件名见 DB.json 的 pdf 与 l 字段，分课文件放 output/pdf/分课横版。可在 output/cann.json 接入本地原文数组，每条含 id、title、text。导入后重新构建。

## 可选组件

- 拍卷校对使用 pip 安装 rapidocr-onnxruntime==1.4.4、opencv-python、Pillow。需要本地 OCR 模型。运行 python tools/exam330/serve.py --ocr-only 可单独使用。请人工检查代码符号。
- CUDA 检查在 Windows 优先使用 CUDA Toolkit 中的 nvcc 和 MSVC。也支持 NVRTC 12.6，将 nvrtc64_120_0.dll 与 nvrtc-builtins64_126.dll 放在 tools/cudacheck/nvrtc。只编译检查，请只检测可信输入。
- CUDA 子集模拟需要 Node 24 和另行取得的 [EasyInfra](https://github.com/dingn42/easyinfra/tree/bebe7862ca29956eeb876531c29235d2b81b407e) 源码，放至 tmp/easyinfra，保留 src/lib/cudasim 结构。上游支持范围可能小于扩展环境。
- CUDA 手册与 cuBLAS 原文按各自条款准备。安装 beautifulsoup4，创建 tmp/manual 文件夹并把 NVIDIA CUDA Programming Guide 在线目录页存为该目录下的 index.html。在 PowerShell 7 中运行以下命令。下载需要网络和 curl.exe，检索使用本地文件。

      python tools/manual/download.py > tmp/manual-fetch.log
      python tools/manual/extract.py
      python build.py --vectors

原创软件按上层 AGPL-3.0-only 许可。数据权利见上层 README。代码卡 MIT 许可、版权声明及来源随 inkSource.json 保留。第三方模型、库、课程原件及手册请依各自许可取得。
