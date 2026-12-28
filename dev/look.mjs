// Two more looks: a floor, and the lights of the README picture.
export default async (page, panel) => {
  const hass = (domain, service, data, target) => page.evaluate(a => document.querySelector('home-assistant').hass.callService(...a), [domain, service, data, target]);
  const data = await page.evaluate(() => document.querySelector('home-assistant').hass.callWS({type: 'pult/get'}));
  const widgets = data.current.layout.pages[0].widgets;
  await hass('light', 'turn_on', {brightness_pct: 60}, {entity_id: widgets.find(w => w.module === 'light').bind.light});
  const rooms = widgets.filter(w => w.module === 'room').map(w => w.bind.light);
  await hass('light', 'turn_off', {}, {entity_id: rooms.slice(1, 4)});
  await page.waitForTimeout(1200);
  if (process.env.FLOOR) { await panel.getByRole('button', {name: process.env.FLOOR}).click(); await page.waitForTimeout(2500); }
};
