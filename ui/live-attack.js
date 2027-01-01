(function (root) {
  'use strict';

  const score = () => root.SCTMG_SCOREBOARD;
  const engine = () => root.SCTMG_ENGINE;
  const log = () => root.SCTMG_TABLE_ROLL_LOG;
  const unit = (id) => root.SCTMG_UNITS.OFFICIAL_UNITS.find((entry) => entry.id === id);
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const squadKey = (row) => row.playerKey + '|' + row.uid;
  let dialog;
  let body;
  let notice;
  let returnTo;

  function liveDrafts(saved = log().read()) {
    if (Array.isArray(saved.liveDrafts)) return saved.liveDrafts;
    return saved.liveDraft ? [saved.liveDraft] : [];
  }

  function squadRef(row) {
    if (!row) return null;
    const { playerKey, uid, unitId, roomCode, instance } = row;
    return { playerKey, uid, unitId, roomCode, instance };
  }

  function draftAttacker(draft, targets) {
    const manual = draft.manual?.open ? draft.manual : null;
    const ref = manual ? manual.attackerRef : draft.attackerRef;
    const key = manual ? manual.attackerKey : draft.attacker;
    return targets.find((row) => ref ? score().sameTableSquad(ref, row) : squadKey(row) === key);
  }

  function savedAttacks(target) {
    return getDrafts().attacks.filter((draft) => score().sameTableSquad(draft.target, target));
  }

  function saveAttack(draft) {
    if (!hasAttackProgress(draft)) return;
    const saved = log().read();
    if (saved.entries.some((entry) => entry.id === draft.id)) return;
    const others = liveDrafts(saved).filter((row) => row.id !== draft.id);
    log().save({ liveDraft: null, liveDrafts: [draft, ...others].slice(0, 24) });
  }

  function correctionDrafts() {
    const { liveCorrections } = log().read();
    return Array.isArray(liveCorrections) ? liveCorrections : [];
  }

  function hasAttackProgress(draft) {
    if (draft.started || draft.dice || (draft.distance !== '' && draft.distance != null)) return true;
    const manual = draft.manual;
    return Boolean(manual && (manual.open || manual.weapon || (manual.hits !== '' && manual.hits != null)
      || Number(manual.bypass) || Number(manual.armorSaved) || Number(manual.evadeSaved) || Number(manual.dmgPerHit) > 1));
  }

  function getDrafts() {
    const saved = log().read();
    const recorded = new Set(saved.entries.map((entry) => entry.id));
    for (const receipt of score().getStateSnapshot().tableRollReceipts) recorded.add(receipt.id);
    return {
      attacks: liveDrafts(saved).filter((row) => !recorded.has(row.id) && hasAttackProgress(row)),
      corrections: Array.isArray(saved.liveCorrections) ? saved.liveCorrections : [],
    };
  }

  function resumeChoices(targets, drafts = getDrafts().attacks) {
    const stageNames = { attack: 'Attack dice', armour: 'Armour saves', evade: 'Evade saves', result: 'Result preview' };
    return drafts.flatMap((draft) => {
      const defender = targets.find((row) => score().sameTableSquad(row, draft.target));
      const attacker = draftAttacker(draft, targets);
      const expectedAttacker = draft.manual?.open ? draft.manual.attackerRef || draft.manual.attackerKey
        : draft.attackerRef || draft.attacker;
      if (!defender || (expectedAttacker && !attacker)) return [];
      const savedAttack = attacker && draft.dice && prepareAttack(attacker, defender, draft).attacks
        .find((attack) => attack.ctx.weapon.name === draft.weapon);
      const stage = draft.manual?.open ? 'Manual dice'
        : savedAttack && matchesSavedDice(draft, savedAttack, attacker, defender)
          ? stageNames[draft.dice.trail?.at(-1)] || 'Attack dice' : 'Attack setup';
      return [{ draft, defender, attacker, stage }];
    });
  }

  function resumeFromMatch(id) {
    openShell(() => document.getElementById('btnSbResumeAttack'));
    const choice = resumeChoices(score().getTableTargets()).find(({ draft }) => draft.id === id);
    if (choice) showAttack(choice.defender, choice.draft, true);
    else status('This attack draft is no longer available in the current match.');
  }

  function saveCorrection(correction, patch) {
    const { entry, version } = correction;
    const drafts = correctionDrafts();
    const otherVersion = drafts.some((row) => row.id === entry.id && row.version !== version);
    if (otherVersion && score().getTableRollCorrection(entry.id).version !== version) return;
    log().save({ liveCorrections: [{ id: entry.id, version, ...patch },
      ...drafts.filter((row) => row.id !== entry.id)].slice(0, 16) });
  }

  function clearCorrection(correction) {
    return { liveCorrections: correctionDrafts().filter((row) =>
      row.id !== correction.entry.id || row.version !== correction.version) };
  }

  function openShell(triggerLookup, title = 'Resolve attack in Live') {
    if (!dialog) {
      dialog = document.getElementById('liveAttackDialog');
      body = dialog.querySelector('#liveAttackBody');
      notice = dialog.querySelector('#liveAttackNotice');
      let viewportWidth = root.innerWidth;
      let viewportHeight = root.innerHeight;
      new ResizeObserver(() => {
        if (viewportWidth === root.innerWidth && viewportHeight === root.innerHeight) return;
        viewportWidth = root.innerWidth;
        viewportHeight = root.innerHeight;
        revealGuidedStep();
      }).observe(dialog);
      dialog.querySelector('[data-close-live-attack]').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => {
        if (dialog.open) return;
        body.replaceChildren();
        status('');
        score().refreshAttackActions();
        const target = returnTo?.() || document.getElementById('sbMatchNow');
        target?.focus({ preventScroll: true });
        if (target?.id === 'sbLatestAttack') target.scrollIntoView({ block: 'nearest' });
      });
    }
    returnTo = triggerLookup;
    document.getElementById('liveAttackTitle').textContent = title;
    status('');
    if (!dialog.open) dialog.showModal();
  }

  function status(message) {
    notice.hidden = !message;
    notice.textContent = message;
    if (message) {
      notice.focus({ preventScroll: true });
      notice.scrollIntoView({ block: 'nearest' });
    }
  }

  function focusStart(element = document.getElementById('liveAttackTitle')) {
    dialog.scrollTop = 0;
    element.focus({ preventScroll: true });
  }

  function focusDesktopControl(element) {
    focusStart(root.matchMedia('(pointer: fine)').matches ? element : undefined);
  }

  function revealGuidedStep(requestedControl) {
    if (!dialog.open) return;
    const step = body.querySelector('[data-roll-stage]:not([hidden])');
    if (!step) return;
    const visibleTop = dialog.firstElementChild.getBoundingClientRect().bottom + 8;
    const visibleBottom = dialog.getBoundingClientRect().bottom - 8;
    const stepOffset = step.getBoundingClientRect().top - visibleTop;
    const actionOffset = body.querySelector('.guided-actions').getBoundingClientRect().bottom - visibleBottom;
    // On short screens, keep the dice and action visible even if the prompt needs to scroll.
    const firstControl = actionOffset > stepOffset ? step.querySelector('.guided-count') : null;
    const firstOffset = firstControl ? firstControl.getBoundingClientRect().top - visibleTop : stepOffset;
    let offset = firstOffset < 0 ? firstOffset : Math.max(0, Math.min(firstOffset, actionOffset));
    const input = requestedControl || step.querySelector('input:focus');
    if (input) {
      const { top, bottom } = input.getBoundingClientRect();
      offset = Math.max(bottom - visibleBottom, Math.min(offset, top - visibleTop));
    }
    dialog.scrollTop += offset;
  }

  function defenderOptions(row) {
    return { ...row.statuses, size: row.size, upgrades: row.upgrades, modelsAlive: row.modelsAlive,
      damageMarker: row.damageMarker, shieldBroken: !row.shielded };
  }

  function prepareAttack(attacker, target, setup) {
    return root.SCTMG_ATTACK_WORKFLOW.inspectOpening({
      attacker: unit(attacker.unitId), defender: unit(target.unitId),
      attackerOpts: { ...attacker.statuses, size: attacker.size, upgrades: attacker.upgrades,
        modelsAlive: attacker.modelsAlive, siegeMode: setup.siege },
      defenderOpts: { ...defenderOptions(target), evadeGranted: setup.cover },
      mode: setup.mode, distance: setup.mode === 'fighting' ? 1 : Number(setup.distance),
      templateHits: Number(setup.templateHits), overrides: engine().DEFAULT_OVERRIDES,
    });
  }

  function attackPoolKey(attack, attacker, target) {
    const { templateHits, ...context } = attack.ctx;
    return JSON.stringify([squadKey(attacker), attacker.instance, squadKey(target), target.instance,
      context, attack.ctx.isTemplate ? templateHits : null]);
  }

  function attackSetupKey(attack, attacker, target) {
    return JSON.stringify([attacker, target, attack.ctx, attack.defenderBefore, attack.distance]);
  }

  function matchesSavedDice(setup, attack, attacker, target) {
    return Boolean(attack && setup.dice && (setup.poolKey ? setup.poolKey === attackPoolKey(attack, attacker, target)
      : setup.key === attackSetupKey(attack, attacker, target)));
  }

  function showSetup(target, saved = {}, resumeImmediately = false) {
    const attackers = score().getTableTargets().filter((row) => row.playerKey !== target.playerKey);
    const setup = { id: log().newId(), attacker: attackers.length === 1 ? squadKey(attackers[0]) : '',
      mode: score().getStateSnapshot().phaseIdx === 2 ? 'fighting' : 'shooting',
      distance: '', templateHits: '', cover: false, siege: false, ...saved, target };
    body.innerHTML = `
      <p class="live-attack-target"><strong>Defender</strong> ${escape(target.label)} · ${escape(conditionText(target))}</p>
      ${attackers.length ? `<form class="live-attack-setup">
        <label>Attacking squad <select name="attacker" required><option value="">Choose a squad</option>${attackers.map((row) =>
          `<option value="${escape(squadKey(row))}">${escape(row.label)}</option>`).join('')}</select></label>
        <label>Attack type <select name="mode"><option value="shooting">Ranged</option><option value="fighting">Close combat</option></select></label>
        <label data-ranged>Measured distance (in.) <input name="distance" type="number" inputmode="decimal" step="any" min="0" max="120" required></label>
        <label>Weapon <select name="weapon" required></select></label>
        <label class="chk-inline" data-ranged><input name="cover" type="checkbox"> Defender in cover</label>
        <label class="chk-inline" data-siege hidden><input name="siege" type="checkbox"> Siege Mode</label>
        <label data-template hidden>Models under template <input name="templateHits" type="number" inputmode="numeric" min="1" max="${target.modelsAlive}"></label>
        <button type="button" class="btn live-repeat-setup" data-repeat-setup hidden></button>
        <p class="muted" data-weapon-preview aria-live="polite"></p>
        <button class="btn btn-primary" type="submit">Enter physical dice</button>
      </form>` : '<p>Deploy an opposing squad in Live to choose its weapon and calculate the dice pools.</p>'}
      <button type="button" class="btn" data-live-manual>Enter hits and saves manually</button>`;
    const form = body.querySelector('form');
    body.querySelector('[data-live-manual]').addEventListener('click', () => {
      showManual(target, setup.manual || {}, { id: setup.id, setup });
    });
    if (!form) {
      saveAttack(setup);
      focusStart();
      return;
    }
    const fields = form.elements;
    fields.attacker.value = setup.attackerRef && !attackers.some((row) => score().sameTableSquad(row, setup.attackerRef))
      ? '' : setup.attacker;
    fields.mode.value = setup.mode;
    fields.distance.value = setup.distance;
    fields.templateHits.value = setup.templateHits;
    fields.cover.checked = setup.cover;
    fields.siege.checked = setup.siege;
    let selected = setup.weapon;
    let attack;
    let recent;
    const repeat = form.querySelector('[data-repeat-setup]');
    const canResume = (attacker) => matchesSavedDice(setup, attack, attacker, target);

    function update(event) {
      if (event?.target === fields.weapon) {
        selected = fields.weapon.value;
        if (selected) setup.repeatWeapon = null;
      }
      const attacker = attackers.find((row) => squadKey(row) === fields.attacker.value);
      const ranged = fields.mode.value === 'shooting';
      const siege = ranged && ['siege_tank', 'infested_siege_tank'].includes(attacker?.unitId);
      body.querySelectorAll('[data-ranged]').forEach((row) => { row.hidden = !ranged; });
      body.querySelector('[data-siege]').hidden = !siege;
      fields.distance.disabled = !ranged;
      const lastSetup = attacker && score().recentAttackSetup(attacker);
      recent = lastSetup?.mode === fields.mode.value ? lastSetup : null;
      repeat.hidden = !recent;
      if (recent) {
        repeat.textContent = `Use last setup · ${recent.weapon}${ranged ? ` · ${recent.distance}″ · ${recent.cover ? 'cover' : 'open'}` : ''}`;
      }
      if (event) setup.started = true;
      Object.assign(setup, { attacker: fields.attacker.value, attackerRef: squadRef(attacker), mode: fields.mode.value, distance: fields.distance.value,
        cover: ranged && fields.cover.checked, siege: siege && fields.siege.checked, templateHits: fields.templateHits.value });
      const validDistance = !ranged || (fields.distance.value !== '' && fields.distance.validity.valid);
      const options = attacker && validDistance ? prepareAttack(attacker, target, setup) : { attacks: [] };
      const attacks = options.attacks;
      const requested = attacks.find((item) => item.ctx.weapon.name === selected);
      const chooseReplacement = Boolean(setup.repeatWeapon && !requested && attacks.length);
      attack = chooseReplacement ? undefined : requested || attacks[0];
      fields.weapon.innerHTML = attacks.length
        ? (chooseReplacement ? '<option value="">Choose another weapon</option>' : '')
          + attacks.map(({ ctx }) => `<option>${escape(ctx.weapon.name)}</option>`).join('')
        : '<option value="">No weapon available</option>';
      if (attack) fields.weapon.value = selected = attack.ctx.weapon.name;
      setup.weapon = selected;
      const template = Boolean(attack?.ctx.isTemplate);
      body.querySelector('[data-template]').hidden = !template;
      fields.templateHits.disabled = !template;
      fields.templateHits.required = template;
      const resume = canResume(attacker);
      const description = attack
        ? (template && fields.templateHits.value === '' ? 'Enter the number of models under the template to set the pool.'
          : root.SCTMG_ATTACK_WORKFLOW.describePool(attack.ctx).slice(0, 2).join(' · ')) + (ranged ? ' · Check line of sight at the table.' : '')
        : chooseReplacement ? `${setup.repeatWeapon} is unavailable with this setup. Choose another weapon to continue.`
          : options.message || (attacker ? 'Enter the measured distance to check available weapons.' : 'Select the attacking squad.');
      const draftHint = attack && setup.dice?.fields?.some((value) => value !== '' && value != null) && !resume
        ? ' The attack setup changed. Check the new pool before entering dice.' : '';
      const repeatHint = setup.repeatWeapon && ranged && attack ? ' Confirm the measured distance and cover before entering dice.' : '';
      body.querySelector('[data-weapon-preview]').textContent = description + draftHint + repeatHint;
      const begin = form.querySelector('[type="submit"]');
      begin.disabled = !attack;
      begin.textContent = resume ? 'Resume physical dice' : 'Enter physical dice';
      saveAttack(setup);
    }
    repeat.addEventListener('click', () => {
      if (!recent) return;
      const weapon = recent.weapon;
      selected = weapon;
      setup.repeatWeapon = weapon;
      setup.started = true;
      fields.distance.value = recent.distance;
      fields.cover.checked = recent.cover;
      update();
    });
    form.addEventListener('input', update);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!attack) return;
      const attacker = attackers.find((row) => squadKey(row) === setup.attacker);
      const draft = canResume(attacker) ? setup.dice : null;
      setup.key = attackSetupKey(attack, attacker, target);
      setup.poolKey = attackPoolKey(attack, attacker, target);
      setup.started = true;
      if (setup.manual?.open) setup.manual = { ...setup.manual, open: false };
      showGuided(attack, target, attacker, setup, draft);
    });
    update();
    const attacker = attackers.find((row) => squadKey(row) === setup.attacker);
    if (resumeImmediately && canResume(attacker) && form.checkValidity()) {
      form.requestSubmit();
      return;
    }
    const nextField = !fields.attacker.value ? fields.attacker
      : setup.mode === 'shooting' && !fields.distance.value ? fields.distance : fields.weapon;
    focusDesktopControl(nextField);
  }

  function conditionText(row) {
    const wound = row.damageMarker || 0;
    if (row.shielded) return `Shields ${Math.max(0, row.shieldMax - wound)}/${row.shieldMax}`;
    return [row.shieldMax && 'Shields down', wound && `${wound} hull damage`].filter(Boolean).join(' · ') || 'No damage marked';
  }

  function refreshSetup(target, saved) {
    const current = score().getTableTargets().find((row) => score().sameTableSquad(row, target));
    if (current) showSetup(current, saved);
    else status('The defender is no longer deployed. Close this panel and choose a squad in Live.');
  }

  function finish(entry, correction, activateAt, pass = false, clockTo = null) {
    const result = correction ? score().correctTableRoll(entry, correction.version)
      : score().applyTableRoll(entry, { activateAt, pass, clockTo });
    if (result.error) {
      status(result.error);
      return false;
    }
    if (correction) log().replace(entry, clearCorrection(correction));
    else {
      log().record(entry, { liveDraft: null, liveDrafts: liveDrafts().filter((row) => row.id !== entry.id) });
      returnTo = () => document.getElementById('sbLatestAttack');
    }
    document.dispatchEvent(new Event('table-roll-recorded'));
    dialog.close();
    return true;
  }

  function showGuided(attack, target, attacker, setup, saved, correction, chooseCorrectionCount = false) {
    status('');
    const activateAt = !correction && score().attackActivationPhase(attacker);
    const canPass = Boolean(activateAt && score().attackCanPass(attacker));
    const clockTo = canPass ? score().passClockTarget(attacker) : null;
    const focusStage = root.SCTMG_ATTACK_WORKFLOW.renderPhysicalAttack(body, attack, {
      idPrefix: 'live-',
      setupLabel: 'Attack setup',
      applyLabel: correction ? 'Save correction' : 'Apply result to Live',
      canActivate: Boolean(activateAt),
      canPass,
      passClockTo: clockTo,
      fastEntry: true,
      onStep: revealGuidedStep,
      originalResult: correction ? `Recorded: ${correction.entry.damage} damage · ${correction.entry.kills} lost · Supply ${correction.entry.supplyBefore} → ${correction.entry.supplyAfter}` : '',
      onExit: correction ? null : () => {
        refreshSetup(target, savedAttacks(target).find((row) => row.id === setup.id) || setup);
      },
      onDraft: (dice) => {
        if (correction) saveCorrection(correction, { dice });
        else saveAttack({ ...setup, dice });
      },
      onApply: (roll, draft, action) => {
        const { outcome, armorSaved, evadeSaved } = roll.result;
        const before = attack.defenderBefore;
        const snapshot = { attack, attacker, draft };
        const entry = log().newEntry({
          weapon: attack.ctx.weapon.name, attacker: attack.attacker.name, defender: target.name, live: target, liveAttack: snapshot,
          before: log().squadCondition(before), after: log().squadCondition(outcome, before.shieldMax),
          damage: outcome.damageDealt, kills: outcome.kills, supplyBefore: outcome.supplyBefore, supplyAfter: outcome.supplyAfter,
          counts: `${roll.hitsValue} hits${roll.surgeValue == null ? '' : ` · Surge ${roll.surgeValue}`} · ${armorSaved} Armour · ${evadeSaved} Evade`,
          nextState: { modelsAlive: outcome.modelsAlive, shielded: outcome.shielded,
            damageMarker: Math.max(0, outcome.damageMarker - (outcome.shielded ? 0 : outcome.remainingShield)) },
        }, correction?.entry.id || setup.id);
        finish(entry, correction, action === 'apply' ? null : activateAt, action === 'pass', action === 'pass' ? clockTo : null);
      },
    }, saved);
    if (chooseCorrectionCount && root.matchMedia('(pointer: fine)').matches) {
      const shortcut = body.querySelector('[data-correct-count="hits"]');
      focusStart(shortcut);
      shortcut.scrollIntoView({ block: 'nearest' });
      return;
    }
    dialog.scrollTop = 0;
    if (saved?.trail?.length > 1 || root.matchMedia('(pointer: fine)').matches) {
      focusStage();
    } else {
      body.querySelector('#live-guidedAttackHeading')?.focus({ preventScroll: true });
    }
    if (saved?.trail?.length > 1 || root.matchMedia(
      '(orientation: landscape) and (max-height: 540px), (pointer: fine) and (max-height: 720px)'
    ).matches) {
      revealGuidedStep();
    }
  }

  const manualCounts = [
    ['hits', 'Hits rolled', 0, 120], ['bypass', 'Hits that skip Armour', 0, 120],
    ['armorSaved', 'Armour saves passed', 0, 120], ['evadeSaved', 'Evade saves passed', 0, 120],
    ['dmgPerHit', 'Damage per unsaved hit', 1, 12],
  ];

  function showManual(target, saved, { id, setup, correction }) {
    status('');
    const attackers = correction ? [] : score().getTableTargets().filter((row) => row.playerKey !== target.playerKey);
    const ref = saved.attackerRef || setup?.attackerRef;
    const selected = ref && !attackers.some((row) => score().sameTableSquad(row, ref)) ? '' : saved.attackerKey ?? setup?.attacker;
    const initialCount = (key, min) => {
      // Older drafts represented cleared inputs with null.
      if (saved[key] !== undefined) return saved[key];
      return key === 'hits' ? '' : min;
    };
    body.innerHTML = `
      <p class="live-attack-target"><strong>Defender</strong> ${escape(target.label)} · ${escape(conditionText(target))}</p>
      <form class="live-manual">
        <div class="live-manual-fields">
          ${correction ? `<div class="inline-controls guided-correction-counts" role="group" aria-label="Correct a dice count">
            ${[['hits', 'Hits'], ['bypass', 'Bypass'], ['armorSaved', 'Armour'], ['evadeSaved', 'Evade'], ['dmgPerHit', 'Damage per hit']]
              .map(([key, label]) => `<button type="button" class="btn btn-sm" data-edit-count="${key}">Edit ${label}</button>`).join('')}
          </div>` : ''}
          <div class="live-manual-counts">
            <label>Weapon name <input name="weapon" maxlength="80" enterkeyhint="next" value="${escape(saved.weapon || '')}"></label>
            ${attackers.length ? `<label>Attacking squad (optional) <select name="attackerKey"><option value="">No squad selected</option>
              ${attackers.map((row) => `<option value="${escape(squadKey(row))}" ${squadKey(row) === selected ? 'selected' : ''}>${escape(row.label)}</option>`).join('')}
            </select></label>` : ''}
          </div>
          <div class="live-manual-counts">${manualCounts.map(([key, label, min, max]) => `<div>
            <label for="live-count-${key}">${label}</label>
            <div class="live-dice-stepper">
              <input id="live-count-${key}" name="${key}" type="number" inputmode="numeric" enterkeyhint="next" min="${min}" max="${max}" step="1" value="${escape(initialCount(key, min))}" required>
              <button type="button" class="btn" data-count="${key}" data-by="-1" aria-label="Decrease ${label.toLowerCase()}">−1</button>
              <button type="button" class="btn" data-count="${key}" data-by="1" aria-label="Increase ${label.toLowerCase()}">+1</button>
              ${min === 0 ? `<button type="button" class="btn" data-count="${key}" data-by="0" aria-label="Enter zero for ${label.toLowerCase()}">0</button>` : ''}
            </div>
          </div>`).join('')}</div>
        </div>
        <div class="live-manual-review">
          ${correction ? `<p class="muted">Recorded: ${correction.entry.damage} damage · ${correction.entry.kills} lost · Supply ${correction.entry.supplyBefore} → ${correction.entry.supplyAfter}</p>` : ''}
          <p class="live-match-preview" aria-live="polite"></p>
          <p class="muted" data-manual-hint role="status"></p>
          ${correction ? '' : '<p class="muted" data-live-pass-clock hidden></p>'}
          <div class="inline-controls">
            <button type="submit" class="btn btn-primary">${correction ? 'Save correction' : 'Apply result to Live'}</button>
            ${correction ? '' : '<button type="submit" class="btn" data-live-activate hidden>Apply and mark squad activated</button>'}
            ${correction ? '' : '<button type="submit" class="btn" data-live-pass hidden>Finish activation and pass</button>'}
            ${correction ? '' : '<button type="button" class="btn" data-back-live-setup>Attack setup</button>'}
          </div>
        </div>
      </form>`;
    const form = body.querySelector('form');
    body.querySelectorAll('[data-edit-count]').forEach((button) => button.addEventListener('click', () => {
      const field = form.elements[button.dataset.editCount];
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'nearest' });
    }));
    const activate = form.querySelector('[data-live-activate]');
    const pass = form.querySelector('[data-live-pass]');
    let activateAt = null;
    let clockTo = null;
    const read = (property = 'valueAsNumber') => ({
      weapon: form.elements.weapon.value.trim(),
      attackerKey: form.elements.attackerKey?.value || '',
      ...Object.fromEntries(manualCounts.map(([key]) => [key, form.elements[key][property]])),
    });
    const preview = body.querySelector('.live-match-preview');
    let outcome;
    let message;
    function update() {
      const counts = read();
      outcome = root.SCTMG_FAST_ROLLER.computePhysicalRollOutcome(unit(target.unitId), { ...target, ...counts });
      const invalid = manualCounts.find(([key]) => !form.elements[key].validity.valid);
      message = invalid ? `Enter a whole number from ${invalid[2]} to ${invalid[3]} for ${invalid[1].toLowerCase()}.`
        : counts.bypass > outcome.hits ? 'Hits that skip Armour cannot exceed total hits.'
        : counts.armorSaved > outcome.armorPool ? `At most ${outcome.armorPool} Armour saves can pass.`
          : counts.evadeSaved > outcome.bypass + outcome.armorFailed ? 'Evade saves cannot exceed the hits remaining after Armour.' : '';
      const condition = outcome.modelsAfter ? conditionText({ ...outcome.nextState, shieldMax: target.shieldMax }) : 'Squad destroyed';
      preview.textContent = `${outcome.totalIncomingDmg} damage · ${outcome.kills} lost · ${outcome.modelsAfter} models remain · Supply ${outcome.supplyBefore} → ${outcome.supplyAfter} · ${condition}`;
      body.querySelector('[data-manual-hint]').textContent = message;
      const apply = form.querySelector('[type="submit"]');
      apply.disabled = Boolean(message) || !form.checkValidity();
      if (activate) {
        const actor = attackers.find((row) => squadKey(row) === counts.attackerKey);
        activateAt = score().attackActivationPhase(actor);
        activate.hidden = !activateAt;
        activate.disabled = apply.disabled || !activateAt;
        pass.hidden = !score().attackCanPass(actor);
        pass.disabled = apply.disabled || pass.hidden;
        clockTo = pass.hidden ? null : score().passClockTarget(actor);
        const clockHint = form.querySelector('[data-live-pass-clock]');
        clockHint.hidden = !clockTo;
        clockHint.textContent = clockTo ? `Pass starts the ${clockTo} clock.` : '';
      }
      const draft = read('value');
      if (correction) saveCorrection(correction, { manual: draft });
      else saveAttack({ ...setup, started: true, manual: {
        ...draft, open: true, attackerRef: squadRef(attackers.find((row) => squadKey(row) === draft.attackerKey)),
      } });
    }
    form.addEventListener('input', update);
    const fields = Array.from(form.querySelectorAll('input, select'));
    form.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing || !event.target.matches('input')) return;
      event.preventDefault();
      const next = fields[fields.indexOf(event.target) + 1];
      (next || form.querySelector('button[type="submit"]:enabled, input:invalid'))?.focus();
    });
    form.querySelectorAll('[data-count]').forEach((button) => button.addEventListener('click', () => {
      const control = form.elements[button.dataset.count];
      const change = Number(button.dataset.by);
      const old = Number(control.value) || 0;
      control.value = change ? Math.max(Number(control.min), Math.min(Number(control.max), old + change)) : 0;
      update();
    }));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (message) return;
      const counts = read();
      const before = { ...target, remainingShield: target.shielded ? target.shieldMax : 0 };
      const after = { ...outcome.nextState, remainingShield: outcome.nextState.shielded ? target.shieldMax : 0 };
      const attacker = correction?.entry.liveAttacker || attackers.find((row) => squadKey(row) === counts.attackerKey);
      finish(log().newEntry({ weapon: counts.weapon || 'Manual roll', defender: target.name, live: target,
        liveManual: counts, liveAttacker: attacker, attacker: attacker?.name,
        before: log().squadCondition(before), after: log().squadCondition(after, target.shieldMax),
        damage: outcome.totalIncomingDmg, kills: outcome.kills, supplyBefore: outcome.supplyBefore, supplyAfter: outcome.supplyAfter,
        counts: `${counts.hits} hits · ${counts.bypass} bypass · ${counts.armorSaved} Armour · ${counts.evadeSaved} Evade`,
        nextState: outcome.nextState }, correction?.entry.id || id), correction,
      event.submitter === activate || event.submitter === pass ? activateAt : null,
      Boolean(pass && event.submitter === pass), event.submitter === pass ? clockTo : null);
    });
    body.querySelector('[data-back-live-setup]')?.addEventListener('click', () => {
      refreshSetup(target, { ...setup, started: true, manual: { ...read('value'), open: false } });
    });
    update();
    focusDesktopControl(correction || saved.open ? form.elements.hits : undefined);
  }

  function showAttack(target, draft, resume) {
    if (draft?.manual?.open) showManual(target, draft.manual, { id: draft.id, setup: { ...draft, target } });
    else showSetup(target, draft, resume);
  }

  function open(target, resume = false) {
    openShell(() => Array.from(document.querySelectorAll('[data-sb-attack]')).find((el) => el.dataset.sbAttack === squadKey(target)));
    const drafts = savedAttacks(target);
    if (drafts.length < 2) {
      showAttack(target, drafts[0], resume);
      return;
    }
    const targets = score().getTableTargets();
    body.innerHTML = `<p>Choose a saved attack against <strong>${escape(target.label)}</strong>.</p>
      <div class="inline-controls">${drafts.map((draft) => {
        const attacker = draftAttacker(draft, targets);
        const label = attacker ? `Resume attack from ${attacker.label}` : 'Resume saved attack';
        return `<button type="button" class="btn" data-resume-attack="${escape(draft.id)}">${escape(label)}</button>`;
      }).join('')}</div>`;
    body.querySelectorAll('[data-resume-attack]').forEach((button) => button.addEventListener('click', () => {
      const current = score().getTableTargets().find((row) => score().sameTableSquad(row, target));
      const draft = current && savedAttacks(current).find((row) => row.id === button.dataset.resumeAttack);
      if (draft) showAttack(current, draft, true);
      else status('This draft is no longer available. Reopen the squad to see the current attacks.');
    }));
    focusDesktopControl(body.querySelector('[data-resume-attack]'));
  }

  function attackPickers() {
    const { liveAttackPickers } = log().read();
    return Array.isArray(liveAttackPickers) ? liveAttackPickers : [];
  }

  function openNextSquad(message = '') {
    openShell(() => document.getElementById('btnSbNextSquad'), 'Choose the next squad');
    const squads = score().getNextSquads();
    if (!squads.length) {
      body.innerHTML = '<p>There are no unactivated deployed squads on the active side.</p>';
      focusStart();
      if (message) status(message);
      return;
    }
    const phase = score().attackActivationPhase(squads[0]);
    const targets = score().getTableTargets();
    const canAttack = targets.some((row) => row.playerKey !== squads[0].playerKey);
    body.innerHTML = `<form class="live-attack-setup live-next-squad">
      <label>Next squad <select name="squad" required>
        ${squads.length === 1 ? '' : '<option value="">Choose a squad</option>'}
        ${squads.map((row) => `<option value="${escape(squadKey(row))}">${escape(row.label)}</option>`).join('')}
      </select></label>
      <p class="muted" data-next-clock hidden></p>
      ${canAttack ? '<button class="btn btn-primary" type="submit" value="attack">Choose target</button>' : ''}
      <button class="btn" type="${canAttack ? 'submit' : 'button'}" value="pass">Mark activated and pass</button>
    </form>`;
    const form = body.querySelector('form');
    const passButton = form.querySelector('[value="pass"]');
    let clockTo;
    const selected = () => squads.find((row) => squadKey(row) === form.elements.squad.value);
    function update() {
      const actor = selected();
      clockTo = actor ? score().passClockTarget(actor) : null;
      const clockHint = form.querySelector('[data-next-clock]');
      clockHint.hidden = !clockTo;
      clockHint.textContent = clockTo ? `Pass starts the ${clockTo} clock.` : '';
      form.querySelectorAll('button').forEach((button) => { button.disabled = !actor; });
    }
    function submit(pass) {
      const actor = selected();
      const current = score().getNextSquads().find((row) => score().sameTableSquad(row, actor));
      if (!current || score().attackActivationPhase(current) !== phase) {
        return openNextSquad('The active squad or phase changed. Choose from the updated squads.');
      }
      if (!pass) return openFrom(current.playerKey, squadKey(current), 'btnSbNextSquad');
      const result = score().finishSquad(current, phase, clockTo);
      if (result.error) return openNextSquad(result.error);
      dialog.close();
    }
    form.addEventListener('input', update);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submit(event.submitter === passButton);
    });
    if (!canAttack) passButton.addEventListener('click', () => submit(true));
    update();
    focusDesktopControl(form.elements.squad);
    if (message) status(message);
  }

  function openFrom(side, preferredAttacker, trigger) {
    openShell(() => document.getElementById(trigger) || (preferredAttacker && Array.from(document.querySelectorAll('[data-sb-start-from]'))
      .find((el) => el.dataset.sbStartFrom === preferredAttacker)) || document.getElementById('btnSbStartAttack'));
    const targets = score().getTableTargets();
    let attackers = targets.filter((row) => row.playerKey === side);
    let defenders = targets.filter((row) => row.playerKey !== side);
    if (!attackers.length || !defenders.length) {
      body.innerHTML = '<p>Deploy a squad on each side to start an attack.</p>';
      focusStart();
      return;
    }
    const options = (rows, selected) => rows.map((row) => {
      const key = squadKey(row);
      return `<option value="${escape(key)}" ${key === selected ? 'selected' : ''}>${escape(row.label)}</option>`;
    }).join('');
    const roomCode = score().getStateSnapshot().roomCode;
    const samePicker = (row) => row.roomCode === roomCode && row.side === side;
    const saved = attackPickers().find(samePicker);
    const fromRoster = attackers.find((row) => squadKey(row) === preferredAttacker);
    const pending = getDrafts().attacks.find((draft) => draftAttacker(draft, fromRoster ? [fromRoster] : attackers)
      && defenders.some((row) => score().sameTableSquad(row, draft.target)));
    const restoredAttacker = attackers.find((row) => score().sameTableSquad(row, saved?.attacker));
    const initialAttacker = fromRoster || restoredAttacker || (!saved && pending && draftAttacker(pending, attackers))
      || (!saved?.attacker && attackers.length === 1 ? attackers[0] : null);
    const useSavedTarget = saved && (!fromRoster || fromRoster === restoredAttacker);
    const matchTarget = useSavedTarget ? saved.defender : pending?.target;
    const restoredDefender = defenders.find((row) => score().sameTableSquad(row, matchTarget));
    const initialDefender = restoredDefender || (!matchTarget && defenders.length === 1 ? defenders[0] : null);
    body.innerHTML = `<form class="live-attack-setup">
      <label>Attacking squad <select name="attacker" required><option value="">Choose a squad</option>
        ${options(attackers, initialAttacker && squadKey(initialAttacker))}</select></label>
      <label>Defending squad <select name="defender" required><option value="">Choose a target</option>
        ${options(defenders, initialDefender && squadKey(initialDefender))}</select></label>
      <fieldset class="live-recent-targets" hidden>
        <legend>Recent targets</legend>
        <div class="inline-controls" data-recent-targets></div>
      </fieldset>
      <button type="button" class="btn live-repeat-setup" data-repeat-matchup hidden></button>
      <p class="muted" data-existing-attack role="status" hidden></p>
      <button type="submit" class="btn btn-primary">Choose weapon</button>
    </form>`;
    const form = body.querySelector('form');
    const hint = form.querySelector('[data-existing-attack]');
    const recent = form.querySelector('[data-recent-targets]');
    const repeat = form.querySelector('[data-repeat-matchup]');
    const next = form.querySelector('button[type="submit"]');
    const selectedTarget = () => defenders.find((row) => squadKey(row) === form.elements.defender.value);
    const selectedAttacker = () => attackers.find((row) => squadKey(row) === form.elements.attacker.value);
    const matchingDraft = (drafts, attacker) => attacker && drafts.find((draft) => draftAttacker(draft, [attacker]));
    let repeatId;
    function updateRecentTargets() {
      const attacker = selectedAttacker();
      const targets = score().recentAttackTargets(attacker, defenders);
      recent.parentElement.hidden = !targets.length;
      recent.innerHTML = targets.map((target) =>
        `<button type="button" class="btn" data-recent-target="${escape(squadKey(target))}">${escape(target.label)}</button>`).join('');
      const last = attacker && score().recentAttackSetup(attacker);
      const target = last && defenders.find((row) => score().sameTableSquad(row, last.target));
      repeatId = last?.id;
      repeat.hidden = !target || Boolean(matchingDraft(savedAttacks(target), attacker));
      repeat.textContent = target ? `Repeat last matchup · ${target.label} · ${last.weapon}` : '';
    }
    function refreshSquadChoices(current, attacker, target, message = 'A squad is no longer deployed. Choose from the updated squads.') {
      attackers = current.filter((row) => row.playerKey === side);
      defenders = current.filter((row) => row.playerKey !== side);
      form.elements.attacker.innerHTML = '<option value="">Choose a squad</option>' + options(attackers, attacker && squadKey(attacker));
      form.elements.defender.innerHTML = '<option value="">Choose a target</option>' + options(defenders, target && squadKey(target));
      update();
      updateRecentTargets();
      status(message);
    }
    function update() {
      const target = selectedTarget();
      const attacker = selectedAttacker();
      const drafts = target ? savedAttacks(target) : [];
      const draft = matchingDraft(drafts, attacker);
      const missingSquad = (!attacker && !fromRoster && saved?.attacker && !restoredAttacker)
        || (!target && matchTarget && !restoredDefender);
      hint.hidden = !drafts.length && !missingSquad;
      hint.textContent = missingSquad ? 'A saved squad changed. Choose a deployed squad before continuing.'
        : draft ? `Saved attack from ${attacker.name}.` : 'Another attack against this defender is saved.';
      next.textContent = draft ? 'Resume saved attack' : 'Choose weapon';
      next.disabled = !target || !attacker;
    }
    form.addEventListener('input', (event) => {
      status('');
      const selection = { roomCode, side, attacker: squadRef(selectedAttacker()), defender: squadRef(selectedTarget()) };
      log().save({ liveAttackPickers: [selection, ...attackPickers().filter((row) => !samePicker(row))].slice(0, 8) });
      update();
      if (event.target === form.elements.attacker) updateRecentTargets();
    });
    recent.addEventListener('click', (event) => {
      const button = event.target.closest('[data-recent-target]');
      if (!button) return;
      form.elements.defender.value = button.dataset.recentTarget;
      form.requestSubmit();
    });
    repeat.addEventListener('click', () => {
      const current = score().getTableTargets();
      const attacker = current.find((row) => score().sameTableSquad(row, selectedAttacker()));
      const last = attacker && score().recentAttackSetup(attacker);
      const target = last && current.find((row) => score().sameTableSquad(row, last.target));
      if (!target) {
        refreshSquadChoices(current, attacker, null);
        return;
      }
      if (last.id !== repeatId) {
        refreshSquadChoices(current, attacker, null, 'The last matchup changed in another tab. Review the updated shortcut.');
        return;
      }
      const draft = matchingDraft(savedAttacks(target), attacker);
      if (draft) {
        showAttack(target, draft, true);
        return;
      }
      const { mode, weapon, distance, cover, siege } = last;
      showSetup(target, { attacker: squadKey(attacker), attackerRef: squadRef(attacker), started: true,
        mode, weapon, distance, cover, siege, repeatWeapon: weapon });
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const current = score().getTableTargets();
      const target = current.find((row) => score().sameTableSquad(row, selectedTarget()));
      const attacker = current.find((row) => score().sameTableSquad(row, selectedAttacker()));
      if (!target || !attacker) {
        refreshSquadChoices(current, attacker, target);
        return;
      }
      const draft = matchingDraft(savedAttacks(target), attacker);
      if (draft) showAttack(target, draft, true);
      else showSetup(target, { attacker: squadKey(attacker), attackerRef: squadRef(attacker), started: true });
      const pickers = attackPickers();
      const remaining = pickers.filter((row) => !samePicker(row)
        || (row.attacker && !score().sameTableSquad(row.attacker, attacker))
        || (row.defender && !score().sameTableSquad(row.defender, target)));
      if (remaining.length !== pickers.length) log().save({ liveAttackPickers: remaining });
    });
    update();
    updateRecentTargets();
    const { attacker, defender } = form.elements;
    const recentTarget = recent.querySelector('[data-recent-target]');
    const automaticRepeat = !matchTarget && !repeat.hidden;
    const targetControl = defender.value ? (automaticRepeat ? repeat : next) : recentTarget || defender;
    focusDesktopControl(attacker.value ? targetControl : attacker);
  }

  function openCorrection(id, options = {}) {
    openShell(() => (options.fromResult && document.getElementById(options.trigger || 'btnSbCorrectLatest'))
      || document.getElementById('sb-roll-' + id)?.querySelector('[data-sb-correct]')
      || document.getElementById('sbTimelineHeading'));
    const correction = score().getTableRollCorrection(id);
    if (correction.error) {
      body.innerHTML = correction.blockerId ? '<button class="btn" type="button" data-review-later>Review later attack</button>' : '';
      body.querySelector('[data-review-later]')?.addEventListener('click', () => openCorrection(correction.blockerId));
      status(correction.error);
      return;
    }
    const { entry } = correction;
    const saved = correctionDrafts().find((row) => row.id === id);
    const resumable = saved?.version === correction.version ? saved : null;
    function editDice() {
      if (entry.liveAttack) {
        const { attack, attacker, draft } = entry.liveAttack;
        showGuided(attack, entry.live, attacker, {}, resumable?.dice || { ...draft, appliedId: null, trail: ['attack'] },
          correction, !resumable?.dice);
      } else {
        const m = entry.manualBefore;
        const fallback = m && { hits: m.rrHits, bypass: m.rrBypass, armorSaved: m.rrArmourSaved,
          evadeSaved: m.rrEvadeSaved, dmgPerHit: m.rrDmgPerHit };
        showManual(entry.live, { weapon: entry.weapon, ...(resumable?.manual || entry.liveManual || fallback) }, { correction });
      }
    }
    if (options.edit && (!saved || resumable)) {
      editDice();
      return;
    }
    body.innerHTML = `
      <p><strong>${escape(entry.weapon)} → ${escape(entry.defender)}</strong></p>
      <p>${entry.damage} damage · ${entry.kills} lost · Supply ${entry.supplyBefore} → ${entry.supplyAfter}</p>
      ${saved && !resumable ? '<p class="muted">The recorded attack changed. Review the current dice before starting a new correction.</p>' : ''}
      <div class="inline-controls">
        <button class="btn btn-primary" data-edit-dice>${resumable ? 'Resume correction' : 'Edit recorded dice'}</button>
        <button class="btn" data-remove-attack>Undo this attack</button>
      </div>`;
    body.querySelector('[data-edit-dice]').addEventListener('click', editDice);
    body.querySelector('[data-remove-attack]').addEventListener('click', () => {
      const error = retract(correction);
      if (error) return status(error);
      dialog.close();
    });
    focusDesktopControl(body.querySelector('[data-edit-dice]'));
  }

  function retract(correction) {
    const result = score().retractTableRoll(correction.entry.id, correction.version);
    if (result.error) return result.error;
    log().markUndone(correction.entry.id, clearCorrection(correction));
    document.dispatchEvent(new Event('table-roll-recorded'));
  }

  function undo(id) {
    const correction = score().getTableRollCorrection(id);
    const error = correction.error || retract(correction);
    if (!error) return true;
    openCorrection(id, { fromResult: true, trigger: 'btnSbUndoAttack' });
    if (!correction.error) status(error);
    return false;
  }

  root.SCTMG_LIVE_ATTACK = { open, openFrom, openNextSquad, openCorrection, resumeFromMatch, resumeChoices, undo, getDrafts };
}(globalThis));
