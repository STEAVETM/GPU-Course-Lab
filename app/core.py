from dataclasses import dataclass
from pathlib import Path
import sqlite3
from typing import Protocol

class Model(Protocol):
    def generate(self, prompt: str) -> str: ...

class Mock:
    def generate(self, prompt: str) -> str:
        return '模拟后端已收到问题。可在下方查看传入模型的内容。'

class Tools:
    """Define a deployment-specific extension here."""

class Library:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.execute('CREATE TABLE IF NOT EXISTS passages (source TEXT, body TEXT)')

    def add(self, source, body):
        with self.db:
            self.db.execute('INSERT INTO passages VALUES (?,?)', (source, body))

    def search(self, question, limit):
        # Supply a retrieval implementation for your own index.
        return []

@dataclass
class Session:
    model: Model
    library: Library
    tools: Tools
    limit: int = 3

    def ask(self, question: str):
        question = question.strip()
        if not 1 <= len(question) <= 16000:
            raise ValueError('请输入 1 到 16000 字的问题。')
        passages = self.library.search(question,self.limit)
        prompt = '请解答下列问题。'
        if passages:
            prompt += '\n参考资料\n' + '\n'.join(f'[{source}] {body}' for source,body in passages)
        prompt += '\n问题\n' + question
        return dict(reply=self.model.generate(prompt), prompt=prompt, count=len(passages))
