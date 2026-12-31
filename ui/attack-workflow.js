(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.SCTMG_ATTACK_WORKFLOW = factory(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const inches = (value) => `${value}″`;
  const rule = (name) => `<button type="button" class="attack-rule" data-attack-rule="${esc(name)}">${esc(name)}</button>`;

  function inspectOpening(input) {
    const E = root.SCTMG_ENGINE;
    const { attacker, defender, attackerOpts, defenderOpts, mode, distance, templateHits, overrides } = input;
    const flying = E.isFlyingUnit(attacker) || E.isFlyingUnit(defender);
    const engaged = !flying && (mode === 'fighting' || distance <= 1);
    const meleeOnly = mode === 'fighting' || mode === 'melee-duel';
    const phase = meleeOnly || (mode === 'duel' && engaged) ? 'combat' : 'assault';
    const actualDistance = mode === 'fighting' && !flying ? 1 : distance;
    const startingDefender = E.createInitialSquadState(defender, defenderOpts);
    const forPhase = (name) => E.getEffectiveWeapons(attacker, attackerOpts.upgrades, name, attackerOpts).map((weapon) =>
      E.computeWeaponContext(attacker, weapon, defender, {
        attackerOpts, defenderOpts: { ...defenderOpts, engaged: name === 'combat' || engaged || defenderOpts.engaged },
        distance: actualDistance, templateHits, overrides, defState: startingDefender,
      }));
    if (meleeOnly && flying) {
      const canShoot = forPhase('assault').some((ctx) => ctx.eligible);
      return {
        attacks: [],
        message: 'Flying units cannot enter close combat. Choose two ground units for melee.',
        action: canShoot ? { mode: 'shooting', label: 'Use ranged only' } : null,
      };
    }
    if (mode === 'melee-duel' && !engaged) {
      return { attacks: [], message: 'The opening action is a charge. Move into engagement before preparing a close-combat weapon.', action: { distance: 1, label: 'Set distance to 1″' } };
    }
    let contexts = forPhase(phase);
    if (mode === 'duel' && engaged && !contexts.some((ctx) => ctx.eligible)) {
      const ranged = forPhase('assault');
      if (ranged.some((ctx) => ctx.eligible)) contexts = ranged;
    }
    const attacks = contexts.filter((ctx) => ctx.eligible).map((ctx) => ({
      attacker, defender, ctx, defenderBefore: startingDefender,
      distance: actualDistance,
      assumesEngagement: mode === 'fighting' && distance > 1,
    }));
    if (attacks.length) return { attacks };
    if (!contexts.length) {
      const otherPhase = phase === 'assault' ? 'combat' : 'assault';
      const hasAlternative = forPhase(otherPhase).length > 0 && !(otherPhase === 'combat' && flying);
      return {
        attacks,
        message: `${attacker.name} has no ${phase === 'assault' ? 'ranged' : 'close-combat'} weapon in this setup.`,
        action: hasAlternative ? {
          mode: otherPhase === 'assault' ? 'shooting' : 'fighting',
          label: otherPhase === 'assault' ? 'Use ranged only' : 'Use melee only',
        } : null,
      };
    }
    const rangeOnly = contexts.filter((ctx) => ctx.reasons.length === 1 && ctx.reasons[0].startsWith('Out of range'));
    const best = rangeOnly.reduce((a, b) => !a || b.maxRange > a.maxRange ? b : a, null);
    if (best && best.maxRange >= 1 && best.maxRange < distance) {
      return {
        attacks,
        message: `${best.weapon.name} reaches ${inches(best.maxRange)}. You’re at ${inches(distance)}.`,
        action: { distance: best.maxRange, label: `Set distance to ${inches(best.maxRange)}` },
      };
    }
    const ctx = contexts[0];
    const reason = ctx.reasons.find((msg) => !msg.startsWith('Out of range')) || ctx.reasons[0];
    let message = reason;
    let action = null;
    if (reason?.startsWith('Target requires')) {
      message = `${ctx.weapon.name} targets ${ctx.weapon.target.toLowerCase()} units. ${defender.name} is a ${flying && E.isFlyingUnit(defender) ? 'flying' : 'ground'} unit.`;
    } else if (reason?.startsWith('Target HIDDEN')) {
      message = `${defender.name} is Hidden. Move within 4″ to target it with this weapon.`;
      if (ctx.reasons.every((msg) => msg === reason || msg.startsWith('Out of range'))) {
        const next = Math.min(4, ctx.maxRange);
        action = { distance: next, label: `Set distance to ${inches(next)}` };
      }
    } else if (reason?.includes('Engaged')) {
      message = `${ctx.weapon.name} cannot fire while ${reason.startsWith('Target') ? 'the target is engaged' : 'its unit is engaged'} under these settings.`;
    } else if (reason === '0 models armed') {
      message = `No model in the attacking squad is armed with ${ctx.weapon.name}.`;
    }
    return { attacks, action, message: message || 'No weapon can attack with the current settings.' };
  }

  function describePool(ctx) {
    const surge = ctx.effSurgeDice && ctx.effSurgeDice !== '-';
    const otherHitMod = ctx.hitMod - ctx.rangeHitMod;
    return [
      `${ctx.totalDice} attack dice on ${ctx.effHitTN}+`,
      ctx.phase === 'assault' ? `Range ${inches(ctx.distance)}` : 'Close combat',
      ctx.rangeHitMod < 0 ? 'Long Range −1 Hit' : '',
      otherHitMod ? `Other Hit modifiers ${otherHitMod > 0 ? '+' : ''}${otherHitMod}` : '',
      surge ? `Surge ${ctx.isTemplate ? `from ${ctx.templateHits} template hits` : ctx.effSurgeDice}${ctx.surgeMatches ? '' : ' (target tag does not match)'}` : '',
      ctx.burstBonus ? `Burst Fire +${ctx.burstBonus} dice per model` : '',
      ctx.lockedInBonus ? `Locked In +${ctx.lockedInBonus} dice per model` : '',
      ctx.stimpackRoa ? `Stimpack +${ctx.stimpackRoa} die per model` : '',
      ctx.extraRoaMod ? `Other RoA modifiers ${ctx.extraRoaMod > 0 ? '+' : ''}${ctx.extraRoaMod} per model` : '',
      ctx.diceLost ? `Defensive effects removed ${ctx.diceLost} attack dice` : '',
      ctx.effPrecision ? `Precision ${ctx.effPrecision}` : '',
      ctx.effCrit ? `Critical Hit ${ctx.effCrit}` : '',
      ctx.effDodge ? `Dodge ${ctx.effDodge}` : '',
      ctx.effTough ? `Tough ${ctx.effTough}` : '',
      `Armour ${ctx.effArmorTN}+`,
      ctx.effEvadeTN != null ? `Evade ${ctx.effEvadeTN}+ (${ctx.evadeReason})` : 'No Evade roll',
      `${ctx.effDmg} damage per unsaved hit`,
      ctx.pierceTriggered || '',
      ctx.concentratedCap ? `Concentrated Fire caps casualties at ${ctx.concentratedCap}` : '',
    ].filter(Boolean);
  }

  function renderVolleyExplanation(step) {
    const batch = step.batch;
    if (step.chargeInfo) {
      const ci = step.chargeInfo;
      return `<details class="attack-explanation"><summary>Explain this charge</summary>
        <p>At ${inches(ci.startDist)}, speed ${inches(ci.speed)} + roll ${ci.dieUsed}${ci.bonus ? ` + bonus ${inches(ci.bonus)}` : ''} + 1″ engagement reach came to ${inches(ci.totalReach)}.
        ${ci.assistedAdvance ? 'This simulation mode assisted the advance into engagement.' : (ci.succeeded ? 'The unit reached engagement.' : `The roll fell short. The unit finished ${inches(ci.endDist)} away.`)}</p></details>`;
    }
    if (!batch?.outcome) return '';
    const { ctx, outcome } = batch;
    const hasWeapon = Boolean(ctx?.weapon && step.defenderBefore && !batch.isImpact && !batch.isAbilityStrike);
    const notes = [];
    if (hasWeapon) {
      const natural = batch.hits - (batch.precisionSaved || 0);
      notes.push(`<strong>Attack.</strong> ${ctx.firingModels} firing ${ctx.firingModels === 1 ? 'model' : 'models'} rolled ${ctx.totalDice} dice on ${ctx.effHitTN}+. ${natural} hit naturally.${batch.precisionSaved ? ` ${rule('Precision')} turned ${batch.precisionSaved} misses into hits.` : ''}${ctx.rangeHitMod < 0 ? ` ${rule('Long Range')} made the Hit number one higher.` : ''}${ctx.hitMod - ctx.rangeHitMod !== 0 ? ` Other Hit modifiers totaled ${ctx.hitMod - ctx.rangeHitMod > 0 ? '+' : '−'}${Math.abs(ctx.hitMod - ctx.rangeHitMod)}.` : ''}`);
      if (ctx.burstBonus || ctx.lockedInBonus || ctx.stimpackRoa || ctx.extraRoaMod || ctx.diceLost) {
        notes.push(`<strong>Attack dice modifiers.</strong> ${[
          ctx.burstBonus ? `${rule('Burst Fire')} added ${ctx.burstBonus} per firing model.` : '',
          ctx.lockedInBonus ? `${rule('Locked In')} added ${ctx.lockedInBonus} per firing model.` : '',
          ctx.stimpackRoa ? `Stimpack added ${ctx.stimpackRoa} per firing model.` : '',
          ctx.extraRoaMod ? `Other RoA modifiers changed the pool by ${ctx.extraRoaMod} per firing model.` : '',
          ctx.diceLost ? `Defensive effects removed ${ctx.diceLost} dice.` : '',
        ].filter(Boolean).join(' ')}`);
      }
      const surge = batch.surgeRoll;
      if (surge || ctx.effCrit || batch.dodgeBlocked) {
        notes.push(`<strong>Bypass.</strong> ${surge ? `${rule('Surge')} ${surge.matched ? `contributed ${surge.rolled}.` : 'contributed 0 because the target tag did not match.'} ` : ''}${ctx.effCrit ? `${rule('Critical Hit')} added ${ctx.effCrit}. ` : ''}${batch.dodgeBlocked ? `${rule('Dodge')} blocked ${batch.dodgeBlocked}. ` : ''}${batch.bypassCount} of ${batch.hits} hits skipped Armour.`);
      }
    } else {
      notes.push(`<strong>Attack.</strong> ${esc(step.weaponName)} produced ${batch.hits || 0} hits.`);
    }
    if ((batch.armorRolls || []).length) {
      notes.push(`<strong>Armour.</strong> ${batch.armorSaved || 0} of ${batch.armorRolls.length} saves passed${ctx?.effArmorTN != null ? ` on ${ctx.effArmorTN}+` : ''}.${batch.toughSaved ? ` ${rule('Tough')} saved another ${batch.toughSaved}.` : ''}`);
    }
    if ((batch.evadeRolls || []).length) {
      notes.push(`<strong>Evade.</strong> ${batch.evadeSaved || 0} of ${batch.evadeRolls.length} saves passed${ctx?.effEvadeTN != null ? ` on ${ctx.effEvadeTN}+` : ''}.${ctx?.evadeReason ? ` Available because of ${esc(ctx.evadeReason)}.` : ''}`);
    } else if (hasWeapon && batch.damagePoolBeforeEvade > 0 && !ctx.evadeEligible) {
      notes.push('<strong>Evade.</strong> The defender had no Evade roll for this attack.');
    }
    const raw = batch.rawDamage || 0;
    const damage = outcome.damageDealt || 0;
    const dmgText = hasWeapon ? `${batch.finalDamageDice} unsaved hits × ${ctx.effDmg} = ${raw} damage.` : `${raw} damage before allocation.`;
    notes.push(`<strong>Damage.</strong> ${dmgText}${ctx?.pierceTriggered ? ` ${esc(ctx.pierceTriggered)}.` : ''}${damage < raw ? ` Damage reduction stopped ${raw - damage}.` : ''}${damage > raw && ctx?.plaguedBonus ? ` Plagued Munitions added ${damage - raw} non-lethal damage.` : ''}${ctx?.concentratedCap ? ` ${rule('Concentrated Fire')} caps casualties at ${ctx.concentratedCap}.` : ''} ${outcome.kills || 0} models lost${outcome.shieldBroken ? ' and shields broken' : ''}.`);
    return `<details class="attack-explanation"><summary>Explain this result</summary>
      <ol>${notes.map((note) => `<li>${note}</li>`).join('')}</ol>
      ${hasWeapon ? '<button type="button" class="btn btn-sm" data-roll-active>Roll this weapon at the table</button>' : ''}
    </details>`;
  }

  function renderPhysicalAttack(host, attack, callbacks) {
    const E = root.SCTMG_ENGINE;
    const { attacker, defender, ctx, defenderBefore } = attack;
    const surgeProfile = E.getPhysicalSurgeProfile(ctx);
    const surgeHint = [
      surgeProfile.bonus ? 'Enter the die total before adding the bonus.' : '',
      /D3/i.test(ctx.effSurgeDice) ? 'For a D3, roll a D6, divide by two, and round up.' : '',
    ].filter(Boolean).join(' ');
    const read = (field) => field.value === '' ? null : Number(field.value);
    const validCount = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    host.innerHTML = `
      <section class="card guided-attack" aria-labelledby="guidedAttackHeading">
        <header class="card-head">
          <div>
            <h3 id="guidedAttackHeading" class="card-title" tabindex="-1">Roll ${esc(ctx.weapon.name)}</h3>
            <p class="muted">${esc(attacker.name)} → ${esc(defender.name)} · ${esc(inches(attack.distance))}</p>
          </div>
          <button type="button" class="btn btn-sm" id="btnGuidedExit">Table setup</button>
        </header>
        <div class="card-body">
          ${attack.assumesEngagement ? '<p>Close combat assumes the units are engaged at 1″.</p>' : ''}
          <p>${esc(defender.name)} starts with ${defenderBefore.modelsAlive} ${defenderBefore.modelsAlive === 1 ? 'model' : 'models'}${defenderBefore.shielded ? ' and active shields' : ''}${defenderBefore.damageMarker ? ` and a ${defenderBefore.damageMarker}-damage marker` : ''}.</p>
          <ul class="attack-chips">${describePool(ctx).slice(2).map((label) => `<li>${esc(label)}</li>`).join('')}</ul>
          <form id="guidedAttackForm" novalidate>
            <div class="guided-pools">
              <fieldset>
                <legend>Attack</legend>
                <p>Roll <strong>${ctx.totalDice} dice on ${ctx.effHitTN}+</strong>. A natural 1 misses and a natural 6 hits.</p>
                <label>Natural hits <input class="input-sm" type="number" step="1" inputmode="numeric" id="guidedHits" min="0" max="${ctx.totalDice}" /></label>
                ${surgeProfile.min != null ? `<label id="guidedSurgeRow" hidden>Surge roll (${esc(ctx.effSurgeDice)})<input class="input-sm" type="number" step="1" inputmode="numeric" id="guidedSurge" min="${surgeProfile.min}" max="${surgeProfile.max}" /></label>` : ''}
                <p id="guidedSurgeHint" class="muted" hidden>${surgeHint}</p>
                <p id="guidedAttackSummary" class="muted"></p>
              </fieldset>
              <fieldset id="guidedArmourPool" hidden>
                <legend>Armour</legend>
                <p id="guidedArmourPrompt"></p>
                <label id="guidedArmourInput">Armour saves passed <input class="input-sm" type="number" step="1" inputmode="numeric" id="guidedArmour" min="0" /></label>
              </fieldset>
              <fieldset id="guidedEvadePool" hidden>
                <legend>Evade</legend>
                <p id="guidedEvadePrompt"></p>
                <label id="guidedEvadeInput">Evade saves passed <input class="input-sm" type="number" step="1" inputmode="numeric" id="guidedEvade" min="0" /></label>
              </fieldset>
            </div>
            <p class="muted" id="guidedInputHint"></p>
            <div id="guidedOutcome" aria-live="polite" hidden></div>
            <div class="inline-controls">
              <button type="submit" class="btn btn-primary btn-sm" id="btnApplyGuided" disabled>Apply result</button>
              <button type="button" class="btn btn-sm" id="btnEditGuided" hidden>Edit rolls</button>
              <button type="button" class="btn btn-sm" id="btnCarryGuided" hidden>Continue in Roll Helper</button>
              <button type="button" class="btn btn-sm" id="btnGuidedArena">Back to Arena</button>
            </div>
          </form>
        </div>
      </section>`;
    const get = (id) => host.querySelector(`#${id}`);
    const form = get('guidedAttackForm');
    const hits = get('guidedHits');
    const surge = get('guidedSurge');
    const armour = get('guidedArmour');
    const evade = get('guidedEvade');
    const resultEl = get('guidedOutcome');
    const apply = get('btnApplyGuided');
    const edit = get('btnEditGuided');
    const carry = get('btnCarryGuided');
    let applied = null;

    function update() {
      const hitsValue = read(hits);
      const hitsReady = validCount(hitsValue, 0, ctx.totalDice);
      const needsSurge = Boolean(surge && hitsReady && hitsValue + ctx.effPrecision > 0);
      const surgeValue = surge ? read(surge) : null;
      const surgeReady = !needsSurge || validCount(surgeValue, surgeProfile.min, surgeProfile.max);
      const attackReady = hitsReady && surgeReady;
      if (surge) {
        get('guidedSurgeRow').hidden = !needsSurge;
        get('guidedSurgeHint').hidden = !needsSurge || !surgeHint;
      }
      const result = E.resolvePhysicalWeaponBatch(defender, defenderBefore, ctx, {
        hits: hitsValue, surge: surgeValue, armor: read(armour), evade: read(evade),
      });
      get('guidedAttackSummary').textContent = attackReady
        ? `${result.hits} hits${result.precisionSaved ? ` with ${result.precisionSaved} from Precision` : ''}. ${result.bypassCount} skip Armour${result.dodgeBlocked ? ` after Dodge blocks ${result.dodgeBlocked}` : ''}.` : '';
      get('guidedArmourPool').hidden = !attackReady;
      armour.max = result.armorPool;
      get('guidedArmourInput').hidden = result.armorPool === 0;
      get('guidedArmourPrompt').textContent = result.armorPool
        ? `Roll ${result.armorPool} dice on ${ctx.effArmorTN}+. Enter saves before applying Tough.`
        : 'No Armour dice to roll.';
      const armourReady = attackReady && (result.armorPool === 0 || validCount(read(armour), 0, result.armorPool));
      get('guidedEvadePool').hidden = !armourReady;
      evade.max = result.evadePool;
      get('guidedEvadeInput').hidden = result.evadePool === 0;
      get('guidedEvadePrompt').textContent = result.evadePool
        ? `${result.toughSaved ? `Tough saved ${result.toughSaved} more. ` : ''}Roll ${result.evadePool} on ${ctx.effEvadeTN}+ because of ${ctx.evadeReason}.`
        : `${result.toughSaved ? `Tough saved ${result.toughSaved} more. ` : ''}No Evade dice to roll.`;
      const ready = armourReady && (result.evadePool === 0 || validCount(read(evade), 0, result.evadePool));
      const hint = get('guidedInputHint');
      hint.textContent = !hitsReady ? `Enter natural hits from 0 to ${ctx.totalDice}.`
        : (!surgeReady ? `Enter a Surge die total from ${surgeProfile.min} to ${surgeProfile.max}.`
          : (!armourReady ? `Enter Armour saves from 0 to ${result.armorPool}.`
            : (!ready ? `Enter Evade saves from 0 to ${result.evadePool}.` : '')));
      resultEl.hidden = !ready;
      if (ready) {
        const { outcome } = result;
        resultEl.innerHTML = `<p><strong>${applied ? 'Applied' : 'Result preview'}</strong> · ${result.finalDamageDice} unsaved × ${ctx.effDmg} = ${result.rawDamage} damage before allocation.</p>
          <p>${outcome.damageDealt} damage dealt · ${outcome.kills} ${outcome.kills === 1 ? 'model lost' : 'models lost'} · ${outcome.modelsAlive}/${defenderBefore.modelsAlive} remain
          ${outcome.shieldBroken ? ' · Shields broken' : ''}${outcome.damageMarker ? ` · ${outcome.damageMarker}-damage marker` : ''}${outcome.supplyLost ? ` · ${outcome.supplyLost} Supply lost` : ''}.</p>`;
      }
      apply.disabled = !ready || Boolean(applied);
      return ready ? result.outcome : null;
    }

    form.addEventListener('input', update);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (applied) return;
      applied = update();
      if (!applied) return;
      form.querySelectorAll('fieldset').forEach((field) => { field.disabled = true; });
      edit.hidden = false;
      carry.hidden = applied.wiped;
      update();
      edit.focus();
    });
    edit.addEventListener('click', () => {
      applied = null;
      form.querySelectorAll('fieldset').forEach((field) => { field.disabled = false; });
      edit.hidden = true;
      carry.hidden = true;
      update();
      hits.focus();
    });
    carry.addEventListener('click', () => {
      if (applied && !applied.wiped) callbacks.onExit({ defender, defenderBefore, outcome: applied });
    });
    get('btnGuidedExit').addEventListener('click', () => callbacks.onExit());
    get('btnGuidedArena').addEventListener('click', callbacks.onArena);
    update();
  }

  return { inspectOpening, describePool, renderVolleyExplanation, renderPhysicalAttack };
}));
