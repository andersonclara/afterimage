import {test,expect} from '@playwright/test';

test('synthetic scanner keeps uploads local, maps attributes and exports both ratios', async ({page})=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const picture={key:1,title:'Synthetic only',image:'/fixture.png',dateLabel:'2020',firstYear:2020,source:'https://example.invalid',credit:'Synthetic',license:'Test'};
  const match={picture,score:.5};
  await page.route('**/fixture.png',r=>r.fulfill({contentType:'image/png',body:png}));
  await page.route('**/api/runway*',r=>r.fulfill({json:{total:1,pictures:[picture],pictureCount:1,editions:[],candidates:[]}}));
  await page.route('**/api/trends*',r=>r.fulfill({json:{rows:[{name:'2020',analyzed:4,matches:2}],models:['test'],more:false}}));
  await page.route('**/api/analyst*',r=>r.fulfill({json:{status:'insufficient',claims:[]}}));
  const view={name:'Whole outfit',mask:null,colors:['#001122'],score:null,attributes:[{dimension:'color',label:'blue',state:'candidate'}],matches:[match]};
  await page.route('**/api/dna**',r=>r.fulfill({json:r.request().url().endsWith('/scan')?
    {study:'sample-id',garmentMatches:[[],[match]],parser:'test',views:[view,{...view,name:'skirt',mask:png.toString('base64'),score:.6}]}:[match]}));
  await page.goto('/dna');
  await page.locator('input[type=file]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:png});
  await page.getByText('Scan this outfit',{exact:false}).click();
  await page.getByRole('button',{name:'skirt',exact:true}).click();
  await expect(page.locator('.dna-read h2')).toHaveText('skirt');
  await expect(page.locator('.dna-read a')).toHaveAttribute('href','/trends?symbol=COLOR.BLUE');
  await expect(page.locator('.dna-story')).toContainText('2 matching photographs out of 4 classified');
  await page.getByText('Same predicted category',{exact:false}).click();
  await expect(page.getByText('Comparing masked regions',{exact:false})).toBeVisible();
  await page.getByText('Ask the analyst',{exact:true}).click();
  await page.getByRole('button',{name:'Ask about this selection'}).click();
  await expect(page.getByText('Insufficient verified evidence for this question.')).toBeVisible();
  for(const [name,height] of [['Story',1920],['Portrait',1350]] as const){
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:new RegExp(name)}).click();
    const file=await pending;
    const bytes=(await import('node:fs')).readFileSync(await file.path());
    expect(bytes.readUInt32BE(16)).toBe(1080);
    expect(bytes.readUInt32BE(20)).toBe(height);
  }
  await page.getByText('Clear upload',{exact:false}).click();
  await expect(page.locator('.scanner')).toHaveCount(0);
});
