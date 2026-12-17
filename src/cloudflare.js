const API = 'https://api.cloudflare.com/client/v4';

/**
 * @typedef {object} Rule
 * @property {string} id Rule id.
 * @property {string} action Rule action, such as `block`.
 * @property {object} [action_parameters] Action settings.
 * @property {string} description Rule name.
 * @property {boolean} enabled Whether the rule runs.
 * @property {string} expression Filter expression.
 */

/**
 * @typedef {object} Ruleset
 * @property {string} id Ruleset id.
 * @property {number} version Ruleset version.
 * @property {Rule[]} rules Its rules.
 */

/**
 * A small Cloudflare API v4 client for one account and zone.
 */
export class Cloudflare {
  /**
   * @param {string} token API token with Account Filter Lists Edit and Zone WAF Edit.
   */
  constructor(token) {
    this.token = token;
  }

  /**
   * Calls the API and returns `result`, throwing on any API error.
   * @param {string} method HTTP method.
   * @param {string} path Path under /client/v4.
   * @param {unknown} [body] JSON body.
   * @returns {Promise<?>} The response's `result`.
   */
  async call(method, path, body) {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.success) {
      const detail = (data.errors ?? []).map((/** @type {{ code: number, message: string }} */ e) => `${e.code}: ${e.message}`).join('; ');
      throw new Error(`${method} ${path} failed (${response.status}): ${detail || response.statusText}`);
    }
    return data.result;
  }

  /**
   * Finds an account IP list by name.
   * @param {string} accountId Account id.
   * @param {string} name List name.
   * @returns {Promise<{ id: string, name: string, kind: string }>} The list.
   */
  async findList(accountId, name) {
    const lists = await this.call('GET', `/accounts/${accountId}/rules/lists`);
    const list = lists.find((/** @type {{ name: string }} */ l) => l.name === name);
    if (!list) throw new Error(`no list named "${name}" in the account`);
    if (list.kind !== 'ip') throw new Error(`list "${name}" is a ${list.kind} list, not an ip list`);
    return list;
  }

  /**
   * Reads every item of a list, following the cursor.
   * @param {string} accountId Account id.
   * @param {string} listId List id.
   * @returns {Promise<{ ip: string, comment?: string }[]>} The items.
   */
  async listItems(accountId, listId) {
    const items = [];
    let cursor = '';
    do {
      const query = cursor ? `?per_page=500&cursor=${encodeURIComponent(cursor)}` : '?per_page=500';
      const response = await fetch(`${API}/accounts/${accountId}/rules/lists/${listId}/items${query}`, {
        headers: { Authorization: `Bearer ${this.token}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(`reading list items failed (${response.status})`);
      items.push(...data.result);
      cursor = data.result_info?.cursors?.after ?? '';
    } while (cursor);
    return items;
  }

  /**
   * Replaces all items of a list and waits for the bulk operation to finish.
   * @param {string} accountId Account id.
   * @param {string} listId List id.
   * @param {{ ip: string, comment: string }[]} items New items.
   * @returns {Promise<void>}
   */
  async replaceItems(accountId, listId, items) {
    const { operation_id: operationId } = await this.call('PUT', `/accounts/${accountId}/rules/lists/${listId}/items`, items);
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const operation = await this.call('GET', `/accounts/${accountId}/rules/lists/bulk_operations/${operationId}`);
      if (operation.status === 'completed') return;
      if (operation.status === 'failed') throw new Error(`list update failed: ${operation.error}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error(`list update ${operationId} did not finish in 30 s`);
  }

  /**
   * Reads the zone's custom firewall ruleset.
   * @param {string} zoneId Zone id.
   * @returns {Promise<Ruleset>} The ruleset.
   */
  firewallRuleset(zoneId) {
    return this.call('GET', `/zones/${zoneId}/rulesets/phases/http_request_firewall_custom/entrypoint`);
  }

  /**
   * Replaces one rule's expression, keeping its action, description and state.
   * @param {string} zoneId Zone id.
   * @param {string} rulesetId Ruleset id.
   * @param {Rule} rule The current rule.
   * @param {string} expression New expression.
   * @returns {Promise<Ruleset>} The updated ruleset.
   */
  updateRuleExpression(zoneId, rulesetId, rule, expression) {
    return this.call('PATCH', `/zones/${zoneId}/rulesets/${rulesetId}/rules/${rule.id}`, {
      action: rule.action,
      action_parameters: rule.action_parameters,
      description: rule.description,
      enabled: rule.enabled,
      expression,
    });
  }
}
