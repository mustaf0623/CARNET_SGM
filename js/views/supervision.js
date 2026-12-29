/* js/views/supervision.js — Analyses descriptives de présence */

const SUPERVISION_HOUR_HISTORY_SIZE = 5;

function supervisionSessions(data, programmeId, year) {
  return data.sessions
    .filter(session => (programmeId === 'global' || session.programmeId === programmeId)
      && (year === 'toutes' || periodMatches(session.date, year)))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function supervisionPointages(data, session) {
  const programme = data.programmes.find(item => item.id === session.programmeId);
  return data.pointages.filter(pointage => {
    if (pointage.sessionId !== session.id) return false;
    if (pointage.statut === 'present') return true;
    const membre = data.membres.find(item => item.id === pointage.membreId);
    return pointage.statut === 'absent' && isPriorityProgram(programme, memberCategoryAt(membre, session));
  });
}

function supervisionRate(rows) {
  const total = rows.reduce((count, row) => count + row.total, 0);
  const present = rows.reduce((count, row) => count + row.present, 0);
  return { present, total, rate: total ? Math.round((present / total) * 100) : 0 };
}

function supervisionCoverage(data, sessions) {
  const pointagesBySession = new Map();
  data.pointages.forEach(pointage => {
    if (pointage.statut !== 'present' && pointage.statut !== 'absent') return;
    if (!pointagesBySession.has(pointage.sessionId)) pointagesBySession.set(pointage.sessionId, new Set());
    pointagesBySession.get(pointage.sessionId).add(pointage.membreId);
  });

  const rows = sessions.map(session => {
    const programme = data.programmes.find(item => item.id === session.programmeId);
    const expectedMembers = new Set(data.membres
      .filter(member => !member.ap
        && memberInProgramme(member, session.programmeId)
        && isPriorityProgram(programme, memberCategoryAt(member, session)))
      .map(member => member.id));
    const pointagedMembers = pointagesBySession.get(session.id) || new Set();
    const recorded = Array.from(pointagedMembers).filter(memberId => expectedMembers.has(memberId)).length;
    const expected = expectedMembers.size;
    return {
      session, expected, recorded, missing: expected - recorded,
      rate: expected ? Math.round((recorded / expected) * 100) : null,
    };
  });
  const expected = rows.reduce((total, row) => total + row.expected, 0);
  const recorded = rows.reduce((total, row) => total + row.recorded, 0);
  return {
    rows,
    expected,
    recorded,
    incompleteSessions: rows.filter(row => row.missing > 0).length,
    rate: expected ? Math.round((recorded / expected) * 100) : null,
  };
}

function supervisionBreakdowns(data, sessions) {
  const categories = new Map();
  const places = new Map();
  sessions.forEach(session => {
    const place = sessionLieu(session).trim() || 'Lieu non renseigné';
    const placeEntry = places.get(place) || { sessions: 0, present: 0, total: 0 };
    placeEntry.sessions++;
    supervisionPointages(data, session).forEach(pointage => {
      if (pointage.statut !== 'present' && pointage.statut !== 'absent') return;
      const membre = data.membres.find(item => item.id === pointage.membreId);
      if (!membre) return;
      const sessionCategory = memberCategoryAt(membre, session);
      const category = normaliseCategorie(sessionCategory) || String(sessionCategory || '').trim() || 'Non définie';
      const categoryEntry = categories.get(category) || { present: 0, total: 0 };
      categoryEntry.total++;
      if (pointage.statut === 'present') categoryEntry.present++;
      categories.set(category, categoryEntry);
      placeEntry.total++;
      if (pointage.statut === 'present') {
        placeEntry.present++;
      }
    });
    places.set(place, placeEntry);
  });
  return {
    categories: Array.from(categories, ([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr')),
    places: Array.from(places, ([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'fr')),
  };
}

function supervisionHourHeatmap(data, sessions, scheduleDeviations) {
  const rows = new Map();
  const memberIds = new Set(data.membres.map(member => member.id));
  const deviationsBySession = new Map(scheduleDeviations.map(deviation => [deviation.session.id, deviation]));

  sessions.forEach(session => {
    const startMinutes = supervisionClockMinutes(session.heureDebut);
    if (startMinutes === null) return;
    const pointages = supervisionPointages(data, session).filter(pointage =>
      (pointage.statut === 'present' || pointage.statut === 'absent')
        && memberIds.has(pointage.membreId)
    );
    if (!pointages.length) return;

    const hour = Math.floor(startMinutes / 60);
    const place = sessionLieu(session).trim() || 'Lieu non renseigné';
    const key = `${session.programmeId}\u0000${place}`;
    const programme = data.programmes.find(item => item.id === session.programmeId);
    const row = rows.get(key) || {
      programmeId: session.programmeId,
      programmeName: programme ? programme.nom : 'Programme supprimé',
      place, sessions: 0, present: 0, total: 0, hours: new Map(),
    };
    const cell = row.hours.get(hour) || {
      sessions: 0, present: 0, total: 0, lateStarts: [], lateEnds: [],
    };
    row.sessions++;
    cell.sessions++;
    const deviation = deviationsBySession.get(session.id);
    if (deviation && deviation.startDelay > 0) cell.lateStarts.push(deviation);
    if (deviation && deviation.endDelay > 0) cell.lateEnds.push(deviation);

    pointages.forEach(pointage => {
      cell.total++;
      row.total++;
      if (pointage.statut === 'present') {
        cell.present++;
        row.present++;
      }
    });

    row.hours.set(hour, cell);
    rows.set(key, row);
  });

  const programmes = new Map();
  rows.forEach(row => {
    const programme = programmes.get(row.programmeId) || {
      id: row.programmeId, name: row.programmeName, hours: new Set(), rows: [],
    };
    row.hours.forEach((cell, hour) => programme.hours.add(hour));
    programme.rows.push(row);
    programmes.set(row.programmeId, programme);
  });

  return {
    programmes: Array.from(programmes.values())
      .map(programme => ({
        ...programme,
        hours: Array.from(programme.hours).sort((a, b) => a - b),
        rows: programme.rows.sort((a, b) => a.place.localeCompare(b.place, 'fr')),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  };
}

function supervisionActivityBreakdown(members) {
  const categories = new Map();
  const totals = { actif: 0, moyen: 0, pasDuTout: 0, nonRenseigne: 0, total: 0 };
  members.forEach(member => {
    const category = normaliseCategorie(member.categorie)
      || String(member.categorie || '').trim()
      || 'Non définie';
    const row = categories.get(category) || {
      name: category, actif: 0, moyen: 0, pasDuTout: 0, nonRenseigne: 0, total: 0,
    };
    const status = memberActivityStatus(member);
    row[status]++;
    row.total++;
    totals[status]++;
    totals.total++;
    categories.set(category, row);
  });
  return {
    categories: Array.from(categories.values())
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'fr')),
    totals,
  };
}

function supervisionTrend(sessions, data) {
  const byMonth = new Map();
  sessions.forEach(session => {
    const month = sessionMonth(session.date);
    if (!month) return;
    const row = byMonth.get(month) || { month, present: 0, total: 0 };
    const stats = sessionStats(data, session.id);
    row.present += stats.present;
    row.total += stats.total;
    byMonth.set(month, row);
  });
  return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month))
    .map(row => ({ ...row, rate: row.total ? Math.round((row.present / row.total) * 100) : 0 }));
}

function supervisionSignal(sessions, data) {
  if (sessions.length < 6) return null;
  const previous = supervisionRate(sessions.slice(-6, -3).map(session => sessionStats(data, session.id)));
  const recent = supervisionRate(sessions.slice(-3).map(session => sessionStats(data, session.id)));
  return { previous, recent, difference: recent.rate - previous.rate };
}

function supervisionCompareVenues(data, sessions, venueA, venueB) {
  const venueStats = new Map([
    [venueA, { sessions: 0, pointages: new Map() }],
    [venueB, { sessions: 0, pointages: new Map() }],
  ]);
  sessions.forEach(session => {
    const venue = sessionLieu(session).trim();
    const stats = venueStats.get(venue);
    if (!stats) return;
    stats.sessions++;
    supervisionPointages(data, session).forEach(pointage => {
      if (pointage.statut !== 'present' && pointage.statut !== 'absent') return;
      const memberStats = stats.pointages.get(pointage.membreId) || { present: 0, total: 0 };
      memberStats.total++;
      if (pointage.statut === 'present') memberStats.present++;
      stats.pointages.set(pointage.membreId, memberStats);
    });
  });

  const a = venueStats.get(venueA);
  const b = venueStats.get(venueB);
  const pairedMembers = Array.from(a.pointages.entries()).filter(([memberId]) => b.pointages.has(memberId));
  if (!pairedMembers.length) {
    return { venueA: a, venueB: b, matchedMembers: 0, rateA: null, rateB: null, difference: null };
  }
  const rateA = pairedMembers.reduce((sum, [memberId, stats]) => sum + stats.present / stats.total, 0) / pairedMembers.length;
  const rateB = pairedMembers.reduce((sum, [memberId]) => {
    const stats = b.pointages.get(memberId);
    return sum + stats.present / stats.total;
  }, 0) / pairedMembers.length;
  return {
    venueA: a, venueB: b, matchedMembers: pairedMembers.length,
    rateA: Math.round(rateA * 100), rateB: Math.round(rateB * 100),
    difference: Math.round((rateB - rateA) * 100),
  };
}

function supervisionClockMinutes(timestamp) {
  if (!timestamp) return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : date.getHours() * 60 + date.getMinutes();
}

function supervisionMedian(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function supervisionSessionOrder(session) {
  const timestamp = Date.parse(session.heureDebut || session.heureFin || `${session.date}T00:00:00`);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

function supervisionClockLabel(minutes) {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

function supervisionMinutesAfter(actual, usual) {
  let difference = actual - usual;
  if (difference > 720) difference -= 1440;
  if (difference < -720) difference += 1440;
  return difference;
}

function supervisionScheduleDeviations(data, selectedSessions, historySessions) {
  const rows = [];

  selectedSessions.forEach(session => {
    const venue = sessionLieu(session).trim() || 'Lieu non renseigné';
    const order = supervisionSessionOrder(session);
    const previousSessions = historySessions
      .filter(previous => previous.id !== session.id
        && previous.programmeId === session.programmeId
        && supervisionSessionOrder(previous) < order)
      .sort((a, b) => supervisionSessionOrder(a) - supervisionSessionOrder(b));
    const historicalMedian = field => {
      const times = previousSessions
        .map(previous => supervisionClockMinutes(previous[field]))
        .filter(time => time !== null)
        .slice(-SUPERVISION_HOUR_HISTORY_SIZE);
      return times.length < SUPERVISION_HOUR_HISTORY_SIZE ? null : supervisionMedian(times);
    };
    const usualStart = historicalMedian('heureDebut');
    const usualEnd = historicalMedian('heureFin');
    const actualStart = supervisionClockMinutes(session.heureDebut);
    const actualEnd = supervisionClockMinutes(session.heureFin);
    const startDelay = actualStart === null || usualStart === null
      ? null
      : supervisionMinutesAfter(actualStart, usualStart);
    const endDelay = actualEnd === null || usualEnd === null
      ? null
      : supervisionMinutesAfter(actualEnd, usualEnd);

    if (startDelay > 0 || endDelay > 0) {
      const programme = data.programmes.find(item => item.id === session.programmeId);
      rows.push({
        session,
        programmeName: programme ? programme.nom : 'Programme supprimé',
        venue,
        actualStart,
        usualStart,
        startDelay,
        actualEnd,
        usualEnd,
        endDelay,
      });
    }
  });

  return rows;
}

function renderSupervision() {
  const d = state.data;
  const allowedProgrammes = d.programmes.filter(programme => accountCanReadProgramme(programme.id));
  const globalAllowed = !isPresidentReadOnly() || !!state.account.scopeGlobal || !!state.account.scopeProgrammeIds.length;
  const defaultProgramme = globalAllowed ? 'global' : (allowedProgrammes[0] ? allowedProgrammes[0].id : 'global');
  if (state.supervisionProgFilter !== 'global' && !accountCanReadProgramme(state.supervisionProgFilter)) {
    state.supervisionProgFilter = defaultProgramme;
  }
  if (!globalAllowed && state.supervisionProgFilter === 'global') state.supervisionProgFilter = defaultProgramme;
  const programmeId = state.supervisionProgFilter;
  const year = state.supervisionYearFilter || 'toutes';
  const sessions = supervisionSessions(d, programmeId, year);
  const accessibleSessions = d.sessions.filter(session => accountCanReadProgramme(session.programmeId));
  const scheduleSessions = accessibleSessions.filter(session =>
    (programmeId === 'global' || session.programmeId === programmeId)
      && (year === 'toutes' || periodMatches(session.date, year))
  );
  const scheduleDeviations = supervisionScheduleDeviations(d, scheduleSessions, accessibleSessions);
  const hourHeatmap = supervisionHourHeatmap(d, scheduleSessions, scheduleDeviations);
  const overall = supervisionRate(sessions.map(session => sessionStats(d, session.id)));
  const coverage = supervisionCoverage(d, sessions);
  const breakdowns = supervisionBreakdowns(d, sessions);
  const activityMembers = d.membres.filter(member => {
    if (programmeId !== 'global') return memberInProgramme(member, programmeId);
    if (isPresidentReadOnly() && !state.account.scopeGlobal) {
      return allowedProgrammes.some(programme => memberInProgramme(member, programme.id));
    }
    return true;
  });
  const activityBreakdown = supervisionActivityBreakdown(activityMembers);
  const venues = Array.from(new Set(sessions.map(session => sessionLieu(session).trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'fr'));
  if (!venues.includes(state.supervisionLieuA)) state.supervisionLieuA = venues[0] || '';
  if (!venues.includes(state.supervisionLieuB) || state.supervisionLieuB === state.supervisionLieuA) {
    state.supervisionLieuB = venues.find(venue => venue !== state.supervisionLieuA) || '';
  }
  const venueComparison = programmeId !== 'global' && state.supervisionLieuA && state.supervisionLieuB
    ? supervisionCompareVenues(d, sessions, state.supervisionLieuA, state.supervisionLieuB)
    : null;
  const trend = supervisionTrend(sessions, d);
  const signal = supervisionSignal(sessions, d);
  const latestTrend = trend.slice(-12);
  const years = getAvailableYears({ ...d, sessions });
  const globalLabel = isPresidentReadOnly() && !state.account.scopeGlobal ? 'Tous les programmes autorisés' : 'Tous les programmes';
  const programmeOptions = (globalAllowed
    ? [`<option value="global" ${programmeId === 'global' ? 'selected' : ''}>${globalLabel}</option>`]
    : []).concat(allowedProgrammes.map(programme =>
      `<option value="${programme.id}" ${programmeId === programme.id ? 'selected' : ''}>${escapeHtml(programme.nom)}</option>`
    )).join('');
  const yearOptions = [`<option value="toutes" ${year === 'toutes' ? 'selected' : ''}>Toutes les années</option>`]
    .concat(years.map(item => `<option value="${item}" ${year === item ? 'selected' : ''}>${item}</option>`)).join('');
  const coverageRows = coverage.rows.slice().sort((a, b) => b.session.date.localeCompare(a.session.date)).slice(0, 12)
    .map(row => {
      const programme = d.programmes.find(item => item.id === row.session.programmeId);
      const programmeName = programme ? programme.nom : 'Programme supprimé';
      const location = sessionLieu(row.session).trim() || 'Lieu non renseigné';
      return `<tr class="${row.missing ? 'supervision-coverage-incomplete' : ''}">
        <td>${escapeHtml(fmtDate(row.session.date))}</td>
        <td>${escapeHtml(programmeName)}<small class="supervision-coverage-context">${escapeHtml(location)}</small></td>
        <td>${row.recorded}/${row.expected}</td>
        <td>${row.expected ? row.missing : '—'}</td>
        <td>${row.rate === null ? '—' : row.rate + '%'}</td>
      </tr>`;
    }).join('');
  const categoryRows = breakdowns.categories.map(category => {
    const rate = category.total ? Math.round((category.present / category.total) * 100) : 0;
    return `<div class="ledger-row">
      <div class="prog-name">${escapeHtml(category.name)}</div>
      <div class="prog-bar-wrap"><div class="prog-bar-fill" style="width:${rate}%"></div></div>
      <div class="prog-pct">${rate}%</div>
      <div class="supervision-meta">${category.present}/${category.total}</div>
    </div>`;
  }).join('');
  const placeRows = breakdowns.places.map(place => {
    const rate = place.total ? Math.round((place.present / place.total) * 100) : 0;
    const frequency = sessions.length ? Math.round((place.sessions / sessions.length) * 100) : 0;
    return `<tr><td>${escapeHtml(place.name)}</td><td>${place.sessions}</td><td>${frequency}%</td><td>${rate}%</td></tr>`;
  }).join('');
  const heatmapCell = cell => {
    if (!cell) return '<td class="supervision-heatmap-cell-empty" aria-label="Aucun pointage pour ce créneau"></td>';
    const rate = cell.total ? Math.round((cell.present / cell.total) * 100) : null;
    const label = rate === null ? '—' : `${rate}%`;
    const heatHue = rate === null ? null : rate <= 50 ? 8 + rate * 0.8 : 48 + (rate - 50) * 1.6;
    const heatStyle = rate === null
      ? ''
      : ` style="--heat-hue:${Math.round(heatHue)};--heat-lightness:${Math.round(95 - rate * 0.16)}%"`;
    const alertMarkup = (kind, deviations, field) => {
      if (!deviations.length) return '';
      const maxDelay = Math.max(...deviations.map(deviation => deviation[field]));
      const details = deviations.map(deviation => {
        const actual = field === 'startDelay' ? deviation.actualStart : deviation.actualEnd;
        const usual = field === 'startDelay' ? deviation.usualStart : deviation.usualEnd;
        return `<small>${escapeHtml(fmtDate(deviation.session.date))} · réel ${supervisionClockLabel(actual)}, habituel ${supervisionClockLabel(usual)} (+${deviation[field]} min)</small>`;
      }).join('');
      return `<details class="supervision-heatmap-alert"><summary>${kind} +${maxDelay} min${deviations.length > 1 ? ` · ${deviations.length} cas` : ''}</summary>${details}</details>`;
    };
    const cellClass = rate === null ? 'supervision-heatmap-cell-empty' : 'supervision-heatmap-cell';
    return `<td class="${cellClass}"${heatStyle}><div class="supervision-heatmap-cell-content" title="${cell.sessions} séance(s), ${cell.present}/${cell.total} pointages">${label}<small>${cell.sessions} séance(s)</small>${alertMarkup('Début', cell.lateStarts, 'startDelay')}${alertMarkup('Fin', cell.lateEnds, 'endDelay')}</div></td>`;
  };
  const hourHeatmapPanels = hourHeatmap.programmes.map(programme => {
    const hourHeaders = programme.hours.map(hour => {
      const nextHour = String((hour + 1) % 24).padStart(2, '0');
      return `<th>${String(hour).padStart(2, '0')}:00–${nextHour}:00</th>`;
    }).join('');
    const rows = programme.rows.map(row => {
      const cells = programme.hours.map(hour => heatmapCell(row.hours.get(hour))).join('');
      const totalRate = row.total ? Math.round((row.present / row.total) * 100) : null;
      return `<tr>
        <td><strong>${escapeHtml(row.place)}</strong></td>
        ${cells}
        <td>${row.sessions}</td>
        <td>${totalRate === null ? '—' : totalRate + '%'}</td>
      </tr>`;
    }).join('');
    return `<section class="supervision-heatmap-program">
      <h4 class="supervision-heatmap-program-title">${escapeHtml(programme.name)}</h4>
      <table class="data-table supervision-heatmap">
        <thead><tr><th>Lieu</th>${hourHeaders}<th>Séances</th><th>Taux global</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>`;
  }).join('');
  const activityRows = activityBreakdown.categories.map(row =>
    `<tr><td>${escapeHtml(row.name)}</td><td>${row.actif}</td><td>${row.moyen}</td><td>${row.pasDuTout}</td><td>${row.nonRenseigne}</td><td>${row.total}</td></tr>`
  ).join('');
  const signalText = !signal
    ? 'Au moins six séances sont nécessaires pour comparer les trois dernières aux trois précédentes.'
    : signal.difference > 5
      ? `Hausse du taux de présence de ${signal.difference} points sur les trois dernières séances (${signal.recent.rate}% contre ${signal.previous.rate}%).`
      : signal.difference < -5
        ? `Baisse du taux de présence de ${Math.abs(signal.difference)} points sur les trois dernières séances (${signal.recent.rate}% contre ${signal.previous.rate}%).`
        : `Taux globalement stable sur les trois dernières séances (${signal.recent.rate}% contre ${signal.previous.rate}%).`;
  const venueOptions = selectedVenue => venues.map(venue =>
    `<option value="${escapeHtml(venue)}" ${venue === selectedVenue ? 'selected' : ''}>${escapeHtml(venue)}</option>`
  ).join('');
  const venueComparisonContent = programmeId === 'global'
    ? '<p class="supervision-signal">Choisissez un programme précis dans les filtres pour comparer ses lieux de séance.</p>'
    : venues.length < 2
      ? '<p class="supervision-signal">Au moins deux lieux renseignés sont nécessaires pour effectuer cette comparaison.</p>'
      : !venueComparison || venueComparison.matchedMembers === 0
        ? '<p class="supervision-signal">Aucun membre n’a de pointages exploitables dans les deux lieux sélectionnés pour cette période.</p>'
        : `<div class="supervision-venue-results">
            <div class="grid grid-2">
              <div class="supervision-venue-result">
                <strong>${escapeHtml(state.supervisionLieuA)}</strong>
                <span>${venueComparison.rateA}% de présence moyenne</span>
                <small>${venueComparison.venueA.sessions} séance(s) · ${Array.from(venueComparison.venueA.pointages.values()).reduce((sum, row) => sum + row.total, 0)} pointage(s)</small>
              </div>
              <div class="supervision-venue-result">
                <strong>${escapeHtml(state.supervisionLieuB)}</strong>
                <span>${venueComparison.rateB}% de présence moyenne</span>
                <small>${venueComparison.venueB.sessions} séance(s) · ${Array.from(venueComparison.venueB.pointages.values()).reduce((sum, row) => sum + row.total, 0)} pointage(s)</small>
              </div>
            </div>
            <p class="supervision-signal ${venueComparison.difference > 0 ? 'is-up' : venueComparison.difference < 0 ? 'is-down' : ''}">
              Écart descriptif : ${venueComparison.difference > 0 ? '+' : ''}${venueComparison.difference} point(s) de pourcentage au ${escapeHtml(state.supervisionLieuB)} par rapport au ${escapeHtml(state.supervisionLieuA)}, calculé sur ${venueComparison.matchedMembers} membre(s) pointé(s) dans les deux lieux.
            </p>
            <p class="supervision-caution">Cette comparaison suit les mêmes membres pour limiter l’effet de composition, mais ne tient pas compte des dates, du contenu des séances ni d’autres facteurs. Elle ne permet pas, à elle seule, de conclure que le lieu a causé l’écart.</p>
          </div>`;

  return `
    <div class="page-head">
      <div>
        <div class="eyebrow">Analyse des données</div>
        <h1 class="page-title">Supervision</h1>
        <p class="page-sub">Tendances, catégories et lieux de présence. Les comparaisons décrivent les données observées et n’impliquent pas de lien de causalité.</p>
      </div>
      <div class="supervision-filters">
        <div class="field"><label>Programme</label><select id="supervisionProgramme">${programmeOptions}</select></div>
        <div class="field"><label>Année</label><select id="supervisionYear">${yearOptions}</select></div>
      </div>
    </div>
    <div class="grid grid-4" style="margin-bottom:18px;">
      ${statCard('Taux de présence', overall.rate + '%', `${overall.present} présences sur ${overall.total} pointages`, 'stat-emerald')}
      ${statCard('Séances analysées', sessions.length, year === 'toutes' ? 'toutes années' : year, 'stat-gold')}
      ${statCard('Lieux observés', breakdowns.places.length, 'lieux distincts', 'stat-emerald')}
      ${statCard(
        'Couverture du pointage',
        coverage.rate === null ? '—' : coverage.rate + '%',
        coverage.expected
          ? `${coverage.recorded}/${coverage.expected} statuts · ${coverage.incompleteSessions} séance(s) incomplète(s)`
          : sessions.length ? 'Aucun membre attendu pour cette période' : 'Aucune séance pour cette période',
        'stat-gold'
      )}
    </div>
    <div class="card" style="margin-bottom:16px;">
      <h3 class="card-title">Couverture par séance</h3>
      <div class="card-sub">12 dernières séances de la période sélectionnée. La couverture mesure la part des statuts Présent ou Absent enregistrés pour les membres attendus.</div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>Séance</th><th>Programme / lieu</th><th>Pointés / attendus</th><th>À renseigner</th><th>Couverture</th></tr></thead>
        <tbody>${coverageRows || '<tr><td colspan="5">Aucune séance pour cette période.</td></tr>'}</tbody>
      </table></div>
      <p class="supervision-caution" style="margin-top:10px;">Un membre attendu est un membre permanent actuellement inscrit au programme et relevant, à la date de la séance, de ses catégories prioritaires si elles sont définies. Les participants ponctuels (AP) sont exclus. En mode rapide, les membres non cochés sont enregistrés absents par défaut : une couverture de 100 % ne garantit donc pas que chaque absence a été vérifiée. Les changements de catégorie sont historisés; l’historique des inscriptions au programme ne l’est pas, les séances passées utilisent donc les inscriptions actuelles.</p>
    </div>
    <div class="card" style="margin-bottom:16px;">
      <h3 class="card-title">Heatmap analytique Programme, Heure et Lieu</h3>
      <div class="card-sub">Une carte par programme : les lignes montrent les lieux et les colonnes ses créneaux réels de début. Seuls les créneaux des séances avec pointages sont affichés. Les couleurs représentent le taux de présence; les alertes de début et de fin sont calculées sur les 5 séances précédentes du programme, sans tenir compte du lieu.</div>
      <div class="supervision-heatmap-legend">
        <span>0 %</span>
        <i class="supervision-heatmap-scale" aria-label="Dégradé du taux de présence faible au taux élevé"></i>
        <span>100 %</span>
        <span class="supervision-heatmap-no-data">— Aucun pointage</span>
      </div>
      <div class="table-wrap supervision-heatmap-scroll">
        ${hourHeatmapPanels || '<p class="supervision-heatmap-empty">Aucune séance avec pointage pour cette période.</p>'}
      </div>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <h3 class="card-title">Évolution mensuelle</h3>
        <div class="card-sub">Taux de présence calculé à partir des pointages pris en compte</div>
        <div class="ledger">${latestTrend.length ? latestTrend.map(row => `<div class="ledger-row">
          <div class="prog-name">${escapeHtml(monthLabel(row.month))}</div>
          <div class="prog-bar-wrap"><div class="prog-bar-fill" style="width:${row.rate}%"></div></div>
          <div class="prog-pct">${row.rate}%</div>
          <div class="supervision-meta">${row.total} pointages</div>
        </div>`).join('') : emptyRow('Aucune donnée de présence pour cette portée.')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">Signaux d’évolution</h3>
        <div class="card-sub">Comparaison descriptive des trois dernières séances avec les trois précédentes</div>
        <p class="supervision-signal ${signal && signal.difference < -5 ? 'is-down' : signal && signal.difference > 5 ? 'is-up' : ''}">${escapeHtml(signalText)}</p>
      </div>
      <div class="card">
        <h3 class="card-title">Taux de présence par catégorie</h3>
        <div class="card-sub">Présences rapportées aux pointages de chaque catégorie</div>
        <div class="ledger">${categoryRows || emptyRow('Aucune donnée de catégorie pour cette portée.')}</div>
      </div>
      <div class="card">
        <h3 class="card-title">Membres par statut d’activité</h3>
        <div class="card-sub">Effectifs par catégorie actuelle, selon le programme sélectionné ; indépendants de la période des séances.</div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>Catégorie</th><th>Actif</th><th>Moyen</th><th>Pas du tout</th><th>Non renseigné</th><th>Total</th></tr></thead>
          <tbody>${activityRows || '<tr><td colspan="6">Aucun membre pour ce programme.</td></tr>'}</tbody>
          ${activityRows ? `<tfoot><tr><th>Total</th><th>${activityBreakdown.totals.actif}</th><th>${activityBreakdown.totals.moyen}</th><th>${activityBreakdown.totals.pasDuTout}</th><th>${activityBreakdown.totals.nonRenseigne}</th><th>${activityBreakdown.totals.total}</th></tr></tfoot>` : ''}
        </table></div>
      </div>
      <div class="card">
        <h3 class="card-title">Fréquence et taux par lieu</h3>
        <div class="card-sub">Nombre de séances et part des séances tenues dans chaque lieu</div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr><th>Lieu</th><th>Séances</th><th>Fréquence</th><th>Présence</th></tr></thead>
          <tbody>${placeRows || '<tr><td colspan="4">Aucun lieu renseigné.</td></tr>'}</tbody>
        </table></div>
      </div>
      <div class="card" style="grid-column:1/-1;">
        <h3 class="card-title">Comparaison exploratoire des lieux</h3>
        <div class="card-sub">Comparaison des taux individuels moyens pour les mêmes membres, dans un seul programme et la période sélectionnée.</div>
        ${programmeId !== 'global' && venues.length >= 2 ? `
          <div class="supervision-venue-filters">
            <div class="field"><label>Lieu de référence</label><select id="supervisionLieuA">${venueOptions(state.supervisionLieuA)}</select></div>
            <div class="field"><label>Lieu comparé</label><select id="supervisionLieuB">${venueOptions(state.supervisionLieuB)}</select></div>
          </div>
        ` : ''}
        ${venueComparisonContent}
      </div>
    </div>`;
}

function attachSupervisionEvents() {
  const programmeSelect = document.getElementById('supervisionProgramme');
  if (programmeSelect) programmeSelect.addEventListener('change', event => {
    const programmeId = event.target.value;
    if (programmeId !== 'global' && !accountCanReadProgramme(programmeId)) {
      showToast('Ce programme ne fait pas partie des accès attribués à votre compte');
      render();
      return;
    }
    state.supervisionProgFilter = programmeId;
    render();
  });
  const yearSelect = document.getElementById('supervisionYear');
  if (yearSelect) yearSelect.addEventListener('change', event => {
    state.supervisionYearFilter = event.target.value;
    render();
  });
  const venueASelect = document.getElementById('supervisionLieuA');
  if (venueASelect) venueASelect.addEventListener('change', event => {
    state.supervisionLieuA = event.target.value;
    if (state.supervisionLieuB === state.supervisionLieuA) {
      const venueBSelect = document.getElementById('supervisionLieuB');
      state.supervisionLieuB = Array.from(venueBSelect.options).map(option => option.value)
        .find(venue => venue !== state.supervisionLieuA) || '';
    }
    render();
  });
  const venueBSelect = document.getElementById('supervisionLieuB');
  if (venueBSelect) venueBSelect.addEventListener('change', event => {
    state.supervisionLieuB = event.target.value;
    render();
  });
}
