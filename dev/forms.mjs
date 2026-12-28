// What the settings say when there is no add-on, and when an address was typed.
export default async (page) => {
  await page.goto('http://127.0.0.1:8124/config/integrations/integration/pult');
  await page.waitForTimeout(2500);
  await page.evaluate(async () => {
    const hass = document.querySelector('home-assistant').hass;
    const [entry] = await hass.callWS({type: 'config_entries/get', domain: 'pult'});
    const form = await hass.callApi('POST', 'config/config_entries/options/flow', {handler: entry.entry_id});
    await hass.callApi('POST', `config/config_entries/options/flow/${form.flow_id}`, {agent: 'claude', model: 'opus'});
    console.warn(form.step_id);
  });
  await page.waitForTimeout(1500);
  await page.locator('ha-config-entry-row ha-icon-button').first().click();
  await page.waitForTimeout(2000);
};
