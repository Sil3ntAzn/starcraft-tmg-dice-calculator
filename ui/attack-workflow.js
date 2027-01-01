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
    const forPhaseOpts = (name) => ({
      attackerOpts, defenderOpts: { ...defenderOpts, engaged: name === 'combat' || engaged || defenderOpts.engaged },
      distance: actualDistance, templateHits, overrides, defState: startingDefender,
    });
    const forPhase = (name) => E.getEffectiveWeapons(attacker, attackerOpts.upgrades, name, attackerOpts).map((weapon) =>
      E.computeWeaponContext(attacker, weapon, defender, forPhaseOpts(name)));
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
      attacker, defender, ctx, defenderBefore: startingDefender, rollOpts: forPhaseOpts(ctx.phase),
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

  function compareOpening(input, weaponName, change, seed, trials = 1600) {
    const baseline = inspectOpening(input);
    const attack = baseline.attacks.find((item) => item.ctx.weapon.name === weaponName);
    if (!attack) return null;
    let alternate;
    let changeLabel;
    if (change.kind === 'cover') {
      const evadeGranted = !input.defenderOpts.evadeGranted;
      alternate = { ...input, defenderOpts: { ...input.defenderOpts, evadeGranted } };
      changeLabel = evadeGranted ? 'Defender in cover' : 'Cover switched off';
    } else if (change.kind === 'siege') {
      const siegeMode = !input.attackerOpts.siegeMode;
      alternate = { ...input, attackerOpts: { ...input.attackerOpts, siegeMode } };
      changeLabel = siegeMode ? 'Siege Mode' : 'Tank Mode';
    } else {
      alternate = { ...input, distance: change.distance };
      changeLabel = `Distance ${inches(change.distance)}`;
    }
    const alternative = inspectOpening(alternate);
    const other = alternative.attacks.find((item) => item.ctx.weapon.name === weaponName)
      || (change.kind === 'siege' ? alternative.attacks[0] : null);
    function sample(candidate) {
      if (!candidate) return { weapon: 'Unavailable', damage: 0, wipe: 0, note: alternative.message || 'This weapon cannot open the attack in this setup.' };
      const random = root.SCTMG_MATCHUP_SHARE.createRandom(seed);
      const options = { ...candidate.rollOpts, random };
      let damage = 0;
      let wipes = 0;
      for (let i = 0; i < trials; i++) {
        const { outcome } = root.SCTMG_ENGINE.rollSingleWeaponBatch(candidate.attacker, candidate.ctx.weapon, candidate.defender, candidate.defenderBefore, options);
        damage += outcome.damageDealt;
        wipes += Number(outcome.wiped);
      }
      return { weapon: candidate.ctx.weapon.name, damage: damage / trials, wipe: wipes / trials };
    }
    return { baseline: sample(attack), alternative: sample(other), changeLabel, trials };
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

  function describeDefenderState(state, shieldMax = state.shieldMax) {
    const shield = Math.max(0, (state.remainingShield || 0) - (state.damageMarker || 0));
    const hull = Math.max(0, (state.damageMarker || 0) - (state.remainingShield || 0));
    return [
      state.modelsAlive > 0 && shieldMax > 0 ? (state.shielded ? `Shields ${shield}/${shieldMax}` : 'Shields broken') : '',
      state.modelsAlive > 0 && hull > 0 ? `${hull} hull damage on the lead model` : '',
    ].filter(Boolean).join(' · ');
  }

  function renderPhysicalAttack(host, attack, callbacks, saved) {
    const E = root.SCTMG_ENGINE;
    const { attacker, defender, ctx, defenderBefore } = attack;
    const surgeProfile = E.getPhysicalSurgeProfile(ctx);
    const surgeHint = [
      surgeProfile.bonus ? 'Enter the die total before adding the bonus.' : '',
      /D3/i.test(ctx.effSurgeDice) ? 'For a D3, roll a D6, divide by two, and round up.' : '',
    ].filter(Boolean).join(' ');
    const read = (field) => field.value === '' ? null : Number(field.value);
    const validCount = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    const stages = { attack: 'Attack', armour: 'Armour', evade: 'Evade', result: 'Result' };
    const countField = (id, label, min = 0, max = '') => `<div class="guided-count">
      <label for="${id}">${esc(label)}</label>
      <div>
        <input class="input-sm" type="number" step="1" inputmode="numeric" enterkeyhint="next"
          id="${id}" min="${min}" max="${max}" aria-describedby="guidedInputHint" />
        <button class="btn btn-sm" type="button" data-roll-field="${id}" data-roll-step="-1" aria-label="Decrease ${esc(label.toLowerCase())}">−1</button>
        <button class="btn btn-sm" type="button" data-roll-field="${id}" data-roll-step="1" aria-label="Increase ${esc(label.toLowerCase())}">+1</button>
        ${min === 0 ? `<button class="btn btn-sm" type="button" data-roll-field="${id}" data-zero-roll aria-label="Enter zero for ${esc(label.toLowerCase())}">0</button>` : ''}
      </div>
    </div>`;
    const beforeStatus = describeDefenderState(defenderBefore);
    host.innerHTML = `
      <section class="card guided-attack" aria-labelledby="guidedAttackHeading">
        <header class="card-head">
          <div>
            <h3 id="guidedAttackHeading" class="card-title" tabindex="-1">Roll ${esc(ctx.weapon.name)}</h3>
            <p class="muted">${esc(attacker.name)} → ${esc(defender.name)} · ${esc(inches(attack.distance))}</p>
          </div>
          ${callbacks.onExit ? `<button type="button" class="btn btn-sm" id="btnGuidedExit">${callbacks.setupLabel || 'Table setup'}</button>` : ''}
        </header>
        <div class="card-body">
          ${attack.assumesEngagement ? '<p>Close combat assumes the units are engaged at 1″.</p>' : ''}
          <p class="guided-defender">${esc(defender.name)} · ${defenderBefore.modelsAlive} ${defenderBefore.modelsAlive === 1 ? 'model' : 'models'}${beforeStatus ? ` · ${esc(beforeStatus)}` : ''}</p>
          <details class="guided-modifiers"><summary>Weapon and modifiers</summary>
            <ul class="attack-chips">${describePool(ctx).slice(2).map((label) => `<li>${esc(label)}</li>`).join('')}</ul>
          </details>
          <form id="guidedAttackForm" novalidate>
            <ol class="guided-progress" aria-label="Roll progress">
              ${Object.entries(stages).map(([key, label]) => `<li data-roll-progress="${key}">${label}</li>`).join('')}
            </ol>
            ${callbacks.originalResult ? `<div class="inline-controls guided-correction-counts" role="group" aria-label="Correct a dice count">
              ${['Hits', ...(surgeProfile.min != null ? ['Surge'] : []), 'Armour', 'Evade'].map((count) =>
                `<button type="button" class="btn btn-sm" data-correct-count="${count.toLowerCase()}">Edit ${count}</button>`).join('')}
            </div>` : ''}
            <div class="guided-pools">
              <fieldset data-roll-stage="attack">
                <legend tabindex="-1">Attack dice</legend>
                <p>Roll <strong>${ctx.totalDice} dice on ${ctx.effHitTN}+</strong>. A natural 1 misses and a natural 6 hits.</p>
                <div class="guided-attack-counts">
                  ${countField('guidedHits', 'Natural hits', 0, ctx.totalDice)}
                  ${surgeProfile.min != null ? `<div id="guidedSurgeRow" hidden>${countField('guidedSurge', `Surge roll (${ctx.effSurgeDice})`, surgeProfile.min, surgeProfile.max)}</div>` : ''}
                </div>
                <p id="guidedSurgeHint" class="muted" hidden>${surgeHint}</p>
                <p id="guidedAttackSummary" class="muted"></p>
              </fieldset>
              <fieldset data-roll-stage="armour" hidden>
                <legend tabindex="-1">Armour saves</legend>
                <p id="guidedArmourPrompt"></p>
                ${countField('guidedArmour', 'Armour saves passed')}
              </fieldset>
              <fieldset data-roll-stage="evade" hidden>
                <legend tabindex="-1">Evade saves</legend>
                <p id="guidedEvadePrompt"></p>
                ${countField('guidedEvade', 'Evade saves passed')}
              </fieldset>
              <section data-roll-stage="result" hidden aria-labelledby="guidedResultHeading">
                <h4 id="guidedResultHeading" tabindex="-1">Result preview</h4>
                <div id="guidedOutcome" class="guided-outcome" aria-live="polite"></div>
              </section>
            </div>
            <p class="muted guided-input-hint" id="guidedInputHint" hidden></p>
            <div class="guided-actions">
              <button type="submit" class="btn btn-primary btn-sm guided-primary" id="btnNextGuided">Next</button>
              <button type="submit" class="btn btn-primary btn-sm guided-primary" id="btnApplyGuided" hidden disabled>${callbacks.applyLabel || 'Apply result'}</button>
              ${callbacks.canActivate ? '<button type="submit" class="btn btn-sm" id="btnApplyAndActivate" hidden disabled>Apply and mark squad activated</button>' : ''}
              ${callbacks.canPass ? '<button type="submit" class="btn btn-sm" id="btnApplyAndPass" hidden disabled>Finish activation and pass</button>' : ''}
              <button type="button" class="btn btn-sm" id="btnBackGuided" hidden>Previous step</button>
              <button type="button" class="btn btn-sm" id="btnEditGuided" hidden>Edit rolls</button>
              <button type="button" class="btn btn-primary btn-sm guided-primary" id="btnCarryGuided" hidden>Continue in Roll Helper</button>
              ${callbacks.onArena ? '<button type="button" class="btn btn-sm" id="btnGuidedArena">Back to Arena</button>' : ''}
            </div>
          </form>
        </div>
      </section>`;
    const prefix = callbacks.idPrefix || '';
    if (prefix) {
      for (const attr of ['id', 'for', 'aria-labelledby', 'aria-describedby']) {
        for (const el of host.querySelectorAll(`[${attr}]`)) el.setAttribute(attr, prefix + el.getAttribute(attr));
      }
    }
    const get = (id) => host.querySelector(`#${prefix}${id}`);
    const form = get('guidedAttackForm');
    const hits = get('guidedHits');
    const surge = get('guidedSurge');
    const armour = get('guidedArmour');
    const evade = get('guidedEvade');
    const resultEl = get('guidedOutcome');
    const next = get('btnNextGuided');
    const back = get('btnBackGuided');
    const apply = get('btnApplyGuided');
    const applyAndActivate = get('btnApplyAndActivate');
    const applyAndPass = get('btnApplyAndPass');
    const edit = get('btnEditGuided');
    const carry = get('btnCarryGuided');
    const trail = saved?.trail?.length ? [...saved.trail] : ['attack'];
    let confirmedAttack = saved?.confirmedAttack ?? null;
    let confirmedArmour = saved?.confirmedArmour ?? null;
    let appliedId = saved?.appliedId || null;
    [hits, surge, armour, evade].forEach((field, index) => {
      if (field) field.value = saved?.fields?.[index] ?? '';
    });
    let applied = appliedId ? getRollState().result.outcome : null;
    const snapshot = () => ({ fields: [hits.value, surge?.value, armour.value, evade.value], trail: [...trail], confirmedAttack, confirmedArmour, appliedId });

    function getRollState() {
      const hitsValue = read(hits);
      const hitsReady = validCount(hitsValue, 0, ctx.totalDice);
      const needsSurge = Boolean(surge && hitsReady && hitsValue + ctx.effPrecision > 0);
      const surgeValue = needsSurge ? read(surge) : null;
      const surgeReady = !needsSurge || validCount(surgeValue, surgeProfile.min, surgeProfile.max);
      const attackReady = hitsReady && surgeReady;
      const result = E.resolvePhysicalWeaponBatch(defender, defenderBefore, ctx, {
        hits: hitsValue, surge: surgeValue, armor: read(armour), evade: read(evade),
      });
      const armourReady = attackReady && (result.armorPool === 0 || validCount(read(armour), 0, result.armorPool));
      const ready = armourReady && (result.evadePool === 0 || validCount(read(evade), 0, result.evadePool));
      return { hitsValue, surgeValue, hitsReady, needsSurge, surgeReady, attackReady, armourReady, ready, result };
    }

    function correctionTrail(count, roll) {
      const stages = ['attack'];
      if (count === 'hits') return stages;
      if (count === 'surge') return roll.needsSurge ? stages : null;
      if (!roll.attackReady || `${roll.hitsValue}:${roll.surgeValue ?? ''}` !== confirmedAttack) return null;
      if (roll.result.armorPool > 0) stages.push('armour');
      if (count === 'armour') return roll.result.armorPool > 0 ? stages : null;
      if (!roll.armourReady || (roll.result.armorPool > 0 && read(armour) !== confirmedArmour)) return null;
      return roll.result.evadePool > 0 ? [...stages, 'evade'] : null;
    }

    function update() {
      const stage = trail.at(-1);
      const roll = getRollState();
      const { hitsReady, needsSurge, surgeReady, attackReady, armourReady, ready, result } = roll;
      const nextStage = stage === 'attack' && result.armorPool > 0 ? 'armour'
        : (stage !== 'evade' && result.evadePool > 0 ? 'evade' : 'result');
      form.querySelectorAll('[data-roll-stage]').forEach((panel) => { panel.hidden = panel.dataset.rollStage !== stage; });
      form.querySelectorAll('[data-roll-progress]').forEach((item) => {
        const key = item.dataset.rollProgress;
        item.hidden = (key === 'armour' && attackReady && result.armorPool === 0)
          || (key === 'evade' && armourReady && result.evadePool === 0);
        if (key === stage) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
      if (surge) {
        get('guidedSurgeRow').hidden = !needsSurge;
        get('guidedSurgeHint').hidden = !needsSurge || !surgeHint;
        surge.setAttribute('aria-invalid', String(needsSurge && read(surge) != null && !surgeReady));
      }
      hits.setAttribute('aria-invalid', String(read(hits) != null && !hitsReady));
      get('guidedAttackSummary').textContent = attackReady
        ? `${result.hits} hits${result.precisionSaved ? ` with ${result.precisionSaved} from Precision` : ''} · ${result.bypassCount} skip Armour${result.dodgeBlocked ? ` after Dodge blocks ${result.dodgeBlocked}` : ''}` : '';
      armour.max = result.armorPool;
      get('guidedArmourPrompt').textContent = `Roll ${result.armorPool} dice on ${ctx.effArmorTN}+.${ctx.effTough ? ' Enter saves before applying Tough.' : ''}`;
      armour.setAttribute('aria-invalid', String(stage === 'armour' && read(armour) != null && !armourReady));
      evade.max = result.evadePool;
      get('guidedEvadePrompt').textContent = `Roll ${result.evadePool} dice on ${ctx.effEvadeTN}+ · ${ctx.evadeReason}.`;
      evade.setAttribute('aria-invalid', String(stage === 'evade' && read(evade) != null && !ready));
      const hint = get('guidedInputHint');
      const hintText = {
        attack: !hitsReady ? `Enter natural hits from 0 to ${ctx.totalDice}.`
          : (!surgeReady ? `Enter a Surge die total from ${surgeProfile.min} to ${surgeProfile.max}.` : ''),
        armour: !armourReady ? `Enter Armour saves from 0 to ${result.armorPool}.` : '',
        evade: !ready ? `Enter Evade saves from 0 to ${result.evadePool}.` : '',
      }[stage];
      hint.hidden = !hintText;
      hint.textContent = hintText || '';
      next.hidden = stage === 'result';
      next.disabled = !(stage === 'attack' ? attackReady : (stage === 'armour' ? armourReady : ready));
      next.textContent = nextStage === 'result' ? 'Review result' : `Next: ${stages[nextStage]}`;
      back.hidden = trail.length === 1 || Boolean(applied);
      apply.hidden = stage !== 'result' || Boolean(applied);
      apply.disabled = apply.hidden || !ready;
      for (const button of [applyAndActivate, applyAndPass].filter(Boolean)) {
        button.hidden = apply.hidden;
        button.disabled = apply.disabled;
      }
      form.querySelectorAll('[data-correct-count]').forEach((button) => {
        button.disabled = !correctionTrail(button.dataset.correctCount, roll);
      });
      edit.hidden = !applied;
      carry.hidden = !applied;
      if (stage === 'result' && ready) {
        const { outcome } = result;
        const condition = describeDefenderState(outcome, defenderBefore.shieldMax);
        get('guidedResultHeading').textContent = applied ? 'Applied result' : 'Result preview';
        const casualties = `${outcome.kills} ${outcome.kills === 1 ? 'model lost' : 'models lost'}`;
        const supply = outcome.supplyLost ? ` · ${outcome.supplyLost} Supply lost` : '';
        const skipped = [!result.armorPool && 'Armour', !result.evadePool && 'Evade'].filter(Boolean);
        resultEl.innerHTML = `${callbacks.originalResult ? `<p class="muted">${esc(callbacks.originalResult)}</p>` : ''}
          <p>${result.finalDamageDice} unsaved × ${ctx.effDmg} = ${result.rawDamage} damage before allocation.</p>
          <p>${outcome.damageDealt} damage dealt · ${casualties} · ${outcome.modelsAlive}/${defenderBefore.modelsAlive} remain${supply}.</p>
          ${condition ? `<p>${esc(condition)}</p>` : ''}
          ${callbacks.fastEntry && skipped.length ? `<p class="muted">Skipped ${skipped.join(' and ')} · no dice to roll</p>` : ''}
          ${callbacks.passClockTo ? `<p class="muted">Pass starts the ${esc(callbacks.passClockTo)} clock.</p>` : ''}`;
      }
    }

    function focusStage() {
      const panel = form.querySelector(`[data-roll-stage="${trail.at(-1)}"]`);
      const input = callbacks.fastEntry && root.matchMedia('(pointer: fine)').matches && panel.querySelector('input');
      const focus = input || panel.querySelector('[tabindex="-1"]');
      focus.focus({ preventScroll: true });
      const rect = focus.getBoundingClientRect();
      const viewport = root.visualViewport;
      const top = viewport?.offsetTop || 0;
      const height = viewport?.height || root.innerHeight;
      if (rect.top < top || rect.bottom > top + height * 0.65) focus.scrollIntoView({ block: 'start' });
    }

    function showStage() {
      update();
      callbacks.onDraft?.(snapshot());
      focusStage();
      callbacks.onStep?.();
    }

    form.addEventListener('input', () => {
      update();
      callbacks.onDraft?.(snapshot());
    });
    const correctionFields = { hits, surge, armour, evade };
    form.querySelectorAll('[data-correct-count]').forEach((button) => button.addEventListener('click', () => {
      const count = button.dataset.correctCount;
      const path = correctionTrail(count, getRollState());
      if (!path) return;
      trail.splice(0, trail.length, ...path);
      update();
      callbacks.onDraft?.(snapshot());
      if (root.matchMedia('(pointer: fine)').matches) correctionFields[count].focus({ preventScroll: true });
      else form.querySelector(`[data-roll-stage="${trail.at(-1)}"] legend`).focus({ preventScroll: true });
      callbacks.onStep?.(correctionFields[count].closest('.guided-count'));
    }));
    form.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || ![hits, surge, armour, evade].includes(event.target)) return;
      const roll = getRollState();
      if (event.target === hits && roll.needsSurge && (!callbacks.fastEntry || !roll.surgeReady)) {
        if (!callbacks.fastEntry) surge.focus();
        else if (roll.hitsReady) {
          surge.focus({ preventScroll: true });
          callbacks.onStep?.();
        }
      } else if (callbacks.fastEntry && !next.disabled && !next.hidden) form.requestSubmit(next);
      else if (!callbacks.fastEntry) return;
      event.preventDefault();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (applied) return;
      const stage = trail.at(-1);
      let roll = getRollState();
      if (stage === 'attack') {
        if (!roll.attackReady) {
          (roll.hitsReady ? surge : hits).focus();
          return;
        }
        const signature = `${roll.hitsValue}:${roll.surgeValue ?? ''}`;
        if (signature !== confirmedAttack) {
          armour.value = '';
          evade.value = '';
          confirmedArmour = null;
          confirmedAttack = signature;
          roll = getRollState();
        }
        trail.push(roll.result.armorPool > 0 ? 'armour' : (roll.result.evadePool > 0 ? 'evade' : 'result'));
      } else if (stage === 'armour') {
        if (!roll.armourReady) { armour.focus(); return; }
        if (read(armour) !== confirmedArmour) {
          confirmedArmour = read(armour);
          evade.value = '';
        }
        trail.push(roll.result.evadePool > 0 ? 'evade' : 'result');
      } else if (stage === 'evade') {
        if (!roll.ready) { evade.focus(); return; }
        trail.push('result');
      } else if (roll.ready) {
        const action = event.submitter === applyAndPass && applyAndPass ? 'pass'
          : event.submitter === applyAndActivate && applyAndActivate ? 'activate' : 'apply';
        appliedId = callbacks.onApply?.(roll, snapshot(), action) || null;
        if (callbacks.onApply && !appliedId) return;
        applied = roll.result.outcome;
      }
      showStage();
    });
    form.querySelectorAll('[data-roll-field]').forEach((button) => button.addEventListener('click', () => {
      const field = get(button.dataset.rollField);
      const step = Number(button.dataset.rollStep);
      const min = Number(field.min);
      const max = Number(field.max);
      const current = read(field) ?? 0;
      const hadSurge = field === hits && getRollState().needsSurge;
      field.value = Number.isNaN(step) ? '0' : String(Math.max(min, Math.min(max, current + step)));
      field.dispatchEvent(new Event('input', { bubbles: true }));
      if (field === hits && hadSurge !== getRollState().needsSurge) callbacks.onStep?.();
    }));
    back.addEventListener('click', () => {
      trail.pop();
      showStage();
    });
    edit.addEventListener('click', () => {
      if (appliedId) callbacks.onRetract?.(appliedId);
      applied = null;
      appliedId = null;
      trail.length = 1;
      showStage();
    });
    carry.addEventListener('click', () => {
      if (applied) callbacks.onExit({ defender, defenderBefore, outcome: applied, weapon: ctx.weapon.name, rollId: appliedId });
    });
    get('btnGuidedExit')?.addEventListener('click', () => callbacks.onExit());
    get('btnGuidedArena')?.addEventListener('click', callbacks.onArena);
    update();
    callbacks.onDraft?.(snapshot());
    return focusStage;
  }

  return { inspectOpening, compareOpening, describePool, renderVolleyExplanation, renderPhysicalAttack };
}));
