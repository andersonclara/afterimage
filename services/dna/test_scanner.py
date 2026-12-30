import io
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from scanner import decode, regions, palette, crop, scan
from triage import classify, apply_batch, evidence


class ScannerTests(unittest.TestCase):
    def test_decode_and_scrub(self):
        image=Image.new('RGB',(42,21),'blue')
        tags=Image.Exif()
        tags[274]=6
        tags[315]='private'
        body=io.BytesIO()
        image.save(body,'JPEG',exif=tags)
        rgb=decode(body.getvalue())
        self.assertEqual(rgb.size,(21,42))
        self.assertFalse(rgb.getexif())
        for bad in [b'not a photo', b'X'*4_000_001]:
            with self.assertRaises(ValueError):
                decode(bad)

    def test_abstention_and_mask(self):
        classes=np.zeros((50,50),int)
        classes[:15]=11
        classes[15:35,10:40]=5
        classes[45:,:10]=9
        classes[45:,-10:]=10
        conf=np.ones_like(classes,dtype=float)
        self.assertEqual(regions(classes,conf*.4),[])
        views=regions(classes,conf)
        self.assertEqual([v[0] for v in views],['skirt','footwear'])
        image=Image.new('RGB',(50,50),'blue')
        self.assertEqual(palette(image,views[0][1]),['#0000FF'])
        self.assertEqual(crop(image,views[0][1]).size,(336,336))

    @patch('scanner.attributes',return_value=[])
    @patch.dict('os.environ',{'DNA_PARSER':''})
    def test_parser_optional(self,_):
        result=scan(Image.new('RGB',(64,48)),lambda data:np.ones(512),lambda v:[])
        self.assertEqual(len(result['views']),1)
        self.assertIsNone(result['views'][0]['mask'])

    def test_independent_labels(self):
        from scanner import multilabel
        self.assertIsNone(multilabel('accessory',np.zeros(8)))
        self.assertEqual(multilabel('accessory',np.array([.28,.1,.23,.15,.2,.2,.12,.10])), 'necklace, gloves')

    def test_leads_are_not_decisions(self):
        kind,priority,year,_=classify(dict(title='Prada runway 2023 backstage'))
        self.assertEqual((kind,priority,year),('context',True,2023))
        with self.assertRaises(ValueError):
            evidence('file:///tmp')
        with self.assertRaises(ValueError):
            apply_batch(None,[{}]*21)
