import json
from pathlib import Path
import unittest

def rows(p):
    for i,line in enumerate(p.read_text('utf8').splitlines(),1):
        try:
            yield json.loads(line)
        except ValueError as ex:
            raise AssertionError(f'{p} line {i}') from ex

class Datasets(unittest.TestCase):
    def test_bank(self):
        sources=list(Path('data').glob('*.jsonl'))
        self.assertTrue(sources)
        for f in sources:
            records=list(rows(f))
            self.assertTrue(records)
            for item in records:
                self.assertEqual(set(item),{'question','answer'})
                for field in item.values():
                    self.assertIsInstance(field,str)
                    self.assertTrue(field.strip())

        self.assertEqual(len(sources),27)
        self.assertEqual(sum(1 for f in sources for _ in rows(f)),6753)
        self.assertEqual(sum(1 for f in sources if f.name.startswith('suite-') for _ in rows(f)),600)

    def test_papers(self):
        expected={'simple':100,'hard':300,'cuda':30,'scope50':50}
        past_count=0
        found=set()
        for f in Path('testsuites').glob('*/paper.jsonl'):
            records=list(rows(f))
            name=f.parent.name
            found.add(name)
            if name in expected:
                self.assertEqual(len(records),expected[name])
            else:
                self.assertTrue(name.startswith('past-'))
                past_count+=len(records)
            self.assertEqual(len(records),len({q['id'] for q in records}))
            for q in records:
                with self.subTest(paper=name,id=q['id']):
                    for key in ('id','tags','kind','question','answer','explanation','rubric'):
                        self.assertTrue(q[key])
                    self.assertIsInstance(q['tags'],list)
                    self.assertIsInstance(q['options'],list)
                    self.assertGreater(q['points'],0)
                    self.assertAlmostEqual(sum(x['score'] for x in q['rubric']),q['points'])
                    for x in q['rubric']:
                        self.assertTrue(x['point'].strip())
                    if name.startswith('past-'):
                        for key in ('version','repair','assumption'):
                            self.assertIn(key,q)
        self.assertTrue(found.issuperset(expected))
        self.assertEqual(past_count,171)

    def test_scope50(self):
        paper=list(rows(Path('testsuites/scope50/paper.jsonl')))
        self.assertEqual(sum(q['points'] for q in paper),100)
        for i,q in enumerate(paper,1):
            self.assertEqual(q['id'],f'F{i:02}')
            self.assertEqual(q['kind'],'单选' if i<=45 else '多选')
            self.assertEqual(len(q['options']),4)
            self.assertRegex(q['answer'],r'^[ABCD]+$')
            self.assertEqual(q['answer'],''.join(sorted(set(q['answer']))))
            self.assertEqual(len(q['answer'])==1,i<=45)
