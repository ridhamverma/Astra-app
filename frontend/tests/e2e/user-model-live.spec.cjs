const {test,expect}=require('@playwright/test');
const {randomUUID}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
test.use({viewport:{width:1600,height:1000}});
test.skip(process.env.ASTRA_LIVE_QA!=='1','Opt-in test requiring the local Astra API and database.');
for(const kind of ['process','delay'])test(`build and replay a user-defined ${kind} model through the real API`,async({page})=>{
 const origin='http://localhost:3100',api='http://localhost:8000';
 const email=`astra-ui-qa-${randomUUID()}@example.com`;
 const response=await page.request.post(`${api}/api/v1/auth/register`,{headers:{Origin:origin},data:{email,password:randomUUID()+randomUUID(),display_name:'Temporary UI verification'}});
 expect(response.status()).toBe(201);
 const auth=await response.json();
 try {
  await page.goto(`${origin}/dashboard?view=projects`);
  await page.getByRole('button',{name:'Create project',exact:true}).click();
  await page.getByRole('dialog',{name:'Create a project'}).getByRole('button',{name:'Create project',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard\?view=projects&project=/);
  const builder=page.locator('.scene3d-draft');
  const properties=page.getByRole('dialog',{name:'Properties'});
  const stepName=properties.getByRole('textbox',{name:'Configuration node name'});
  const middleName=kind==='process'?'Custom packing desk':'Custom inspection hold';
  async function add(type,name,configure){
   await builder.getByRole('combobox',{name:'Add step'}).selectOption(type);
   await stepName.fill(name);
   if(configure)await configure();
   await properties.getByRole('button',{name:'Close properties',exact:true}).click();
  }
  await add('source','Custom parcel arrivals',()=>properties.getByRole('spinbutton',{name:'Maximum entities'}).fill('5'));
  await add(kind,middleName,()=>properties.getByRole('spinbutton',{name:kind==='process'?'Mean service time':'Mean delay time'}).fill('1'));
  await add('sink','Dispatch exit');
  async function connect(from,to){
   await builder.getByRole('combobox',{name:'From',exact:true}).selectOption({label:from});
   await builder.getByRole('combobox',{name:'To',exact:true}).selectOption({label:to});
   await builder.getByRole('button',{name:'Connect steps'}).click();
  }
  await builder.getByText('Steps & links',{exact:true}).click();
  await connect('Custom parcel arrivals',middleName);
  await connect(middleName,'Dispatch exit');
  await builder.getByText('Steps & links',{exact:true}).click();
  const completed=page.waitForResponse(r=>r.url().includes('/api/v1/projects/')&&r.url().endsWith('/runs')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Run simulation',exact:true}).click();
  const runResponse=await completed;expect(runResponse.ok()).toBeTruthy();const run=await runResponse.json();
  expect(run.model.nodes.map(n=>n.type).sort()).toEqual(['source',kind,'sink'].sort());expect(run.model.edges).toHaveLength(2);
  expect(run.model.nodes.find(n=>n.type===kind).name).toBe(middleName);expect(run.summary.total_completed).toBe(5);
  await expect(page.getByRole('tab',{name:'Playback',exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.scene3d-stage canvas')).toBeVisible();
  const slider=page.getByRole('slider',{name:'Playback time'});await slider.focus();await page.keyboard.press('End');
  await expect(page.locator('.playback-status')).toHaveText('Finished');
  await page.reload();
  await builder.getByText('Steps & links',{exact:true}).click();
  const stepList=builder.locator('.scene3d-draft-list');
  await expect(stepList.getByRole('button',{name:middleName,exact:true})).toBeVisible();
  await expect(stepList.getByRole('button',{name:middleName+' → Dispatch exit',exact:true})).toBeVisible();
  await builder.getByText('Steps & links',{exact:true}).click();
  const rerun=page.waitForResponse(r=>r.url().includes('/api/v1/projects/')&&r.url().endsWith('/runs')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Run simulation',exact:true}).click();
  expect((await rerun).ok()).toBeTruthy();
  await expect(page.locator('.scene3d-stage canvas')).toBeVisible();
 } finally {
  // Remove only this test's own account and owned projects; existing users are untouched.
  const backend=path.resolve(__dirname,'../../../backend');
  execFileSync(process.env.ASTRA_QA_PYTHON ?? path.join(backend,'.venv/bin/python'),['-c',`from uuid import UUID\nfrom sqlalchemy import delete\nfrom app.database.session import get_session_factory\nfrom app.models import Project, User\nwith get_session_factory()() as db:\n db.execute(delete(Project).where(Project.user_id == UUID('${auth.user.id}')))\n db.execute(delete(User).where(User.id == UUID('${auth.user.id}')))\n db.commit()`],{cwd:backend});
 }
});
