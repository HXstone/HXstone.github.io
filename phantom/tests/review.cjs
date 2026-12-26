// Run against the built game from phantom/ with playwright-core on NODE_PATH.
// BROWSER=msedge selects Edge. CYCLES=22 runs two warm-ups and 20 measured pairs.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');

async function review(browser, url) {
  const errors = [];
  const tab = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await tab.goto(url);
  await tab.waitForFunction(() => window.__PHANTOM_GAME__);
  await tab.evaluate(() => {
    window.g = window.__PHANTOM_GAME__;
    cancelAnimationFrame(g._raf);
    window.tick = () => { g._updatePlaying(1/60); g.input.endFrame(); };
  });
  await tab.waitForTimeout(800);
  for (const [button, state] of [['[data-open="settings-modal"]','menu'], ['#pause-settings','paused']]) {
    for (const key of ['Enter','Space']) {
      await tab.focus(button);
      await tab.keyboard.press(key);
      assert.deepEqual(await tab.evaluate(() => [g.state, g.ui.modal?.id, g.input.locked]), [state,'settings-modal',false]);
      await tab.keyboard.press('Tab');
      await tab.keyboard.press('Shift+Tab');
      await tab.keyboard.press('Escape');
    }
    if (state === 'paused') break;
    await tab.click('#start-button');
    await tab.waitForFunction(() => g.input.locked);
    assert.equal(await tab.evaluate(() => g.ui.tutorialVisible),true);
    for (const key of ['h','b']) {
      if (key === 'b') await tab.evaluate(() => {
        const bindings = g.settings.set('bindings',{...g.input.bindings,briefing:'KeyB'});
        g._handleSettingChange('bindings',bindings);
      });
      for (const expected of [false,true]) {
        await tab.keyboard.down(key);
        await tab.evaluate(() => tick());
        await tab.keyboard.down(key);
        await tab.evaluate(() => tick());
        await tab.keyboard.up(key);
        assert.equal(await tab.evaluate(() => g.ui.tutorialVisible), expected);
      }
    }
    await tab.evaluate(() => g.ui.showEventBanner({ title:'TEST',hold:3200 }));
    await tab.keyboard.press('Escape');
    await tab.waitForFunction(() => !g.input.locked && g.state==='paused');
  }
  const paused = () => tab.evaluate(() => [g.player.position.toArray(),g.gameTime,g.ui.messages.get('banner')?.ms]);
  const prior = await paused();
  await tab.waitForTimeout(10000);
  assert.deepEqual(await paused(), prior);
  await tab.click('#resume-button');
  await tab.waitForFunction(() => g.input.locked && g.state==='playing');
  await tab.keyboard.press('b');
  assert.equal(await tab.evaluate(() => {tick();return g.ui.tutorialVisible;}), true);
  await tab.keyboard.press('Escape');
  await tab.waitForFunction(() => !g.input.locked);
  await tab.evaluate(() => { g.abortToMenu(); });
  console.log('Keyboard, remap, repeat, pause and resume passed');

  const levels = ['site-09','foundry','port','polar','silo','desert','research','citadel'];
  for (const id of levels) {
    console.log(id, await tab.evaluate(level => {
      const check = (ok,msg) => { if (!ok) throw Error(level+': '+msg); };
      g.state='menu';
      g.selectLevel(level);
      const {mission:m,player:p,ui,renderer:r,enemies:squad}=g;
      const o=m.objective, pad=m.extraction;
      let damageFlashes = 0;
      const oldFlash = ui.flashDamage;
      ui.flashDamage = () => { damageFlashes++; };
      for (const seconds of [61,60,59,3,0]) {
        g.state='playing';
        g.resetMission();
        ui.enterGame();
        m.begin();
        m.update(.03);
        check(!m.started && !m.elapsed,'clock advanced in safe zone');
        p.position.set(o.position.x,o.y,o.position.z+1.6);
        p._applyCamera();
        m.update(.03);
        if (m.requiresClear) {
          check(!m.interactObjective(), 'bypassed lock');
          for (const count of [6,5,4]) {
            const active = squad.enemies.filter(e => e.alive && !e.dormant);
            check(active.length===count,'wave size');
            for (const enemy of active) enemy.takeDamage(9999,{});
          }
          check(g.state==='playing' && !m.objectiveLocked,'clear did not unlock');
        }
        for (let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          p.position.set(o.position.x+Math.sin(a)*1.6,o.y,o.position.z+Math.cos(a)*1.6);
          p.yaw=a;
          p._applyCamera();
          if(m.getPrompt()) break;
        }
        m.elapsed=m.timeLimit-seconds-.01;
        m.update(.01);
        if (seconds===0) {
          check(g.state==='defeat' && !m.interactObjective(), 'timeout');
          continue;
        }
        check(m.interactObjective(), 'objective blocked at '+seconds);
        const banner=ui.el.eventBanner.textContent;
        check(!/MIN REMAINING/i.test(banner) && banner.includes(m.extractionLabel),'exfil text');
        check(Math.abs(m.remaining-seconds)<.001,'timer reset');
        p.position.set(pad.x,pad.y||0,pad.z);
        m.update(.05);
        check(g.state==='victory', 'extraction at '+seconds);
      }
      ui.flashDamage=oldFlash;
      check(!damageFlashes,'wave flashed damage');
      g.state='playing';
      g.resetMission();
      p._applyCamera();
      r.info.autoReset=false;
      r.info.reset();
      g.composer.render();
      g._renderWeapon();
      return {cases:5,calls:r.info.render.calls,triangles:r.info.render.triangles};
    },id));
  }
  await tab.evaluate(() => { g.state='menu';g.selectLevel('site-09'); });
  const readQuality = () => tab.evaluate(() => {
    const {world:w,renderer:r,effects:f}=g;
    if (g.composer) g.composer.render();
    else r.render(g.scene,g.camera);
    return [w.quality, w.directional.castShadow,w.directional.shadow.map?.width || 0,
      w._dustData.count,w.extractionZone.padLight.visible,f.sparks.count,f.smoke.count,!!g.composer];
  });
  for(const q of ['low','medium','high']) {
    await tab.evaluate(q=>{g.settings.set('quality',q);g._applyQuality();},q);
    const hot=await readQuality();
    await tab.reload();
    await tab.waitForFunction(()=>window.__PHANTOM_GAME__);
    await tab.evaluate(()=>{window.g=window.__PHANTOM_GAME__;cancelAnimationFrame(g._raf);});
    assert.deepEqual(await readQuality(),hot);
    assert.equal(hot[0],q);
    console.log('Hot/cold match',hot.join('/'));
  }
  const baseline = {};
  for (let i=0;i<Number(process.env.CYCLES || 4);i++) {
    for (const id of ['site-09','port']) {
      const stats = await tab.evaluate(id => {
        g.selectLevel(id);
        g.composer.render();
        return {...g.renderer.info.memory};
      },id);
      if (i===1) baseline[id]=stats;
      if (i>1) assert.deepEqual(stats,baseline[id]);
    }
  }
  console.log('Stable after warm-up',baseline);
  assert.deepEqual(errors,[]);
}

(async () => {
  const { preview } = await import('vite');
  const server = await preview({preview:{host:'127.0.0.1',port:0,strictPort:false}});
  let browser;
  try {
    browser = await chromium.launch({channel:process.env.BROWSER || 'chrome',headless:true,
      args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
    await review(browser,'http://127.0.0.1:'+server.httpServer.address().port+'/');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
