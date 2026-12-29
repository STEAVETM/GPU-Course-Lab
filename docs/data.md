# 数据字典

文件采用 UTF-8 JSON Lines，每行一个对象。代码缩进与换行在 JSON 解码后恢复。

## 练习题库

data 目录下 question 包含问题、条件、选项及代码，answer 是直接答案。选择题用大写字母，按出现顺序从 A 起算。题面去除空白和题型前缀后查重，未做语义等价保证。备选题中 3 道缺少解题材料，未计入。

**评估隔离**　suite- 开头的文件是六份试卷的练习副本，含答案。请勿将其用于相应评测的检索或训练。其他题源也应先检查题面相似度。程序首次运行的资料表为空。

| 文件 | 题数 |
|---|---:|
| calculation.jsonl | 27 |
| cann.jsonl | 31 |
| cuda-fill.jsonl | 30 |
| cuda-fix.jsonl | 46 |
| cuda-reference.jsonl | 33 |
| cuda.jsonl | 110 |
| gap.jsonl | 110 |
| homework-basic.jsonl | 103 |
| homework-bonus.jsonl | 92 |
| independent-60.jsonl | 60 |
| long-code.jsonl | 200 |
| original-1000.jsonl | 1000 |
| paper-b.jsonl | 126 |
| paper-c.jsonl | 126 |
| practice-30.jsonl | 30 |
| reserve.jsonl | 825 |
| self-authored.jsonl | 3000 |
| short-answer.jsonl | 22 |
| special.jsonl | 40 |
| suite-cuda.jsonl | 30 |
| suite-hard.jsonl | 300 |
| suite-past-2023-final.jsonl | 50 |
| suite-past-2023-midterm.jsonl | 98 |
| suite-past-2024-final.jsonl | 22 |
| suite-simple.jsonl | 100 |
| synthesis.jsonl | 60 |
| textbook.jsonl | 82 |
| 合计 | 6753 |

## 独立卷

读取 testsuites 下各卷目录的 paper.jsonl。用目录和 id 联合定位。仅将 question 和按顺序标注字母的 options 送给模型。评分时再取出其余字段。

| 目录 | 用途 | 题数 | 满分 |
|---|---|---:|---:|
| scope50 | 考纲模拟卷（仅测试集） | 50 | 100 |
| simple | 简单卷 | 100 | 100 |
| hard | 困难卷 | 300 | 460 |
| cuda | CUDA 计算和编程 | 30 | 150 |
| past-2023-midterm | 2023 秋期中照片复原 | 99 | 99 |
| past-2023-final | 2023 期末复原 | 50 | 50 |
| past-2024-final | 2024 期末第 1 至 7 页复原 | 22 | 22 |

- id 为卷内题号，kind 为题型，tags 为知识点字符串列表。
- question 为题干，options 为选项字符串列表，无选项时为空数组。
- answer 为参考答案，aliases 为可接受的其他表述列表，explanation 为解析或推导要点。
- points 为满分。rubric 列出各评分点的 point 描述与 score 分值。选择题按集合完全一致计分，大题按独立评分点累计。

### 往年修复卷

year 表示年份，version 标注复原版本，repair 记载修改，assumption 说明推定条件。参考答案与每题一分均用于练习。遇到条件不足或没有唯一选项时，评分应结合该题记录的假设。期中卷 M23-M20.10 与 M23-M20.12 重复，保留原题号便于核对，练习题库只收一次，故原六卷的 601 个卷内条目对应 600 条练习记录。

考纲卷 scope50 单独存放，未加入练习库。七卷共有 651 个卷内条目。
