/* js/services/supervision-report-pdf.js — Rapport analytique local de supervision */

function buildSupervisionReportDoc(programmeId, period) {
  const d = state.data;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const emerald = [15, 158, 110], emeraldDk = [11, 122, 85], ink = [28, 42, 32];
  const terracotta = [225, 95, 30];
  const faint = [112, 124, 112], gold = [196, 137, 15], line = [220, 225, 214];
  const white = [255, 255, 255], pale = [247, 247, 242];
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  const programme = d.programmes.find(item => item.id === programmeId);
  const programmeLabel = programmeId === 'global'
    ? isPresidentReadOnly() && !state.account.scopeGlobal ? 'Programmes autorisés' : 'Tous les programmes'
    : programme ? programme.nom : 'Programme supprimé';
  const periodLabel = period.label;
  const sessions = supervisionSessions(d, programmeId, period)
    .filter(session => accountCanReadProgramme(session.programmeId));
  const accessibleSessions = d.sessions.filter(session => accountCanReadProgramme(session.programmeId));
  const coverage = supervisionCoverage(d, sessions);
  const breakdowns = supervisionBreakdowns(d, sessions);
  const overall = supervisionRate(sessions.map(session => sessionStats(d, session.id)));
  const trend = supervisionTrend(sessions, d);
  const isGlobal = programmeId === 'global';
  const signal = isGlobal ? null : supervisionSignal(sessions, d);
  const programmeSignals = isGlobal ? supervisionProgrammeSignals(d, sessions) : [];
  const comparableProgrammeSignals = programmeSignals.filter(row => row.signal);
  const today = todayISO();
  const latestCompletedMonth = supervisionPreviousMonthEnd(today);
  const canProject = period.valid
    && (!period.from || period.from <= latestCompletedMonth)
    && (!period.to || period.to >= latestCompletedMonth);
  const forecast = !isGlobal && canProject ? supervisionForecast(trend, period) : null;
  const programmeForecasts = isGlobal
    ? programmeSignals.map(row => ({
      ...row,
      forecast: canProject
        ? supervisionForecast(supervisionTrend(sessions.filter(session => session.programmeId === row.programmeId), d), period)
        : null,
    }))
    : [];
  const scheduleSessions = sessions;
  const scheduleDeviations = supervisionScheduleDeviations(d, scheduleSessions, accessibleSessions);
  let y = 47;

  doc.setFillColor(...emeraldDk); doc.rect(0, 0, pageW, 34, 'F');
  doc.setFillColor(...gold); doc.rect(0, 34, pageW, 1.4, 'F');
  try { doc.addImage(PDF_LOGO_PNG, 'PNG', margin - 0.5, 9.5, 13, 13); }
  catch (error) {
    doc.setFillColor(...white); doc.circle(margin + 6, 16, 6.5, 'F');
    doc.setFont('times', 'bold'); doc.setFontSize(13); doc.setTextColor(...emeraldDk);
    doc.text('C', margin + 6, 18.7, { align: 'center' });
  }
  doc.setFont('times', 'bold'); doc.setFontSize(18); doc.setTextColor(...white);
  doc.text('Section Grand Medine', margin + 17, 15);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(230, 240, 235);
  doc.text('Rapport analytique de supervision', margin + 17, 22);
  doc.setFontSize(8.5);
  doc.text(programmeLabel, pageW - margin, 13, { align: 'right' });
  doc.text(`${periodLabel} · Généré le ${fmtDate(todayISO())} à ${nowTime()}`, pageW - margin, 20, { align: 'right' });

  const drawContinuationHeader = () => {
    doc.setFont('times', 'bold'); doc.setFontSize(10); doc.setTextColor(...emeraldDk);
    doc.text('Section Grand Medine · Supervision', margin, 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...faint);
    doc.text(`${programmeLabel} · ${periodLabel}`, pageW - margin, 13, { align: 'right', maxWidth: contentW * 0.62 });
    doc.setDrawColor(...line); doc.line(margin, 17, pageW - margin, 17);
  };
  const addContentPage = () => {
    doc.addPage();
    drawContinuationHeader();
    y = 25;
  };
  const ensureSpace = needed => {
    if (y + needed > pageH - margin - 27) {
      addContentPage();
      return true;
    }
    return false;
  };
  const paragraph = (text, options) => {
    const config = options || {};
    const fontSize = config.fontSize || 9.5;
    const lineHeight = config.lineHeight || 4.8;
    const lines = doc.splitTextToSize(String(text), contentW);
    ensureSpace(lines.length * lineHeight + 3);
    doc.setFont('helvetica', config.bold ? 'bold' : config.italic ? 'italic' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...(config.color || ink));
    doc.text(lines, margin, y);
    y += lines.length * lineHeight + (config.after === undefined ? 4 : config.after);
  };
  const section = title => {
    ensureSpace(12);
    doc.setFont('times', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...emeraldDk);
    doc.text(title, margin, y);
    y += 7;
  };
  const table = (headers, rows, ratios) => {
    const widths = ratios.map(ratio => contentW * ratio);
    const drawHeader = () => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...white);
      doc.setFillColor(...emeraldDk);
      doc.rect(margin, y - 3.5, contentW, 8, 'F');
      let x = margin;
      headers.forEach((header, index) => {
        doc.text(String(header), x + 2, y + 1.5, { maxWidth: widths[index] - 4 });
        x += widths[index];
      });
      y += 7;
    };
    if (!rows.length) {
      paragraph('Aucune donnée exploitable pour cette section.', { italic: true, color: faint, after: 5 });
      return;
    }
    drawHeader();
    rows.forEach((row, rowIndex) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2);
      const cells = row.map((value, index) => doc.splitTextToSize(String(value), widths[index] - 5));
      const rowHeight = Math.max(7, ...cells.map(cell => cell.length * 4.1 + 2.5));
      if (ensureSpace(rowHeight + 1)) drawHeader();
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2);
      if (rowIndex % 2 === 0) {
        doc.setFillColor(...pale);
        doc.rect(margin, y - 3.2, contentW, rowHeight, 'F');
      }
      let x = margin;
      cells.forEach((cell, index) => {
        doc.setTextColor(...ink);
        doc.text(cell, x + 2, y, { lineHeightFactor: 1.1 });
        x += widths[index];
      });
      y += rowHeight;
    });
    y += 4;
  };
  const drawMetricCards = cards => {
    ensureSpace(30);
    const gap = 4;
    const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
    const cardH = 24;
    cards.forEach((card, index) => {
      const x = margin + index * (cardW + gap);
      doc.setFillColor(...pale); doc.roundedRect(x, y, cardW, cardH, 2, 2, 'F');
      doc.setFillColor(...card.color); doc.roundedRect(x, y, 2, cardH, 1, 1, 'F');
      doc.setFont('times', 'bold'); doc.setFontSize(14); doc.setTextColor(...card.color);
      doc.text(String(card.value), x + 5, y + 11, { maxWidth: cardW - 8 });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...faint);
      doc.text(card.label, x + 5, y + 18, { maxWidth: cardW - 8 });
    });
    y += cardH + 8;
  };
  const drawMonthlyChart = rows => {
    ensureSpace(75);
    section('Évolution mensuelle');
    if (!rows.length) {
      paragraph('Aucun mois avec pointages à représenter.');
      return;
    }
    const firstMonth = rows[0].month;
    const lastMonth = rows[rows.length - 1].month;
    const monthIndex = value => {
      const [year, month] = value.split('-').map(Number);
      return year * 12 + month - 1;
    };
    const firstIndex = monthIndex(firstMonth);
    const monthCount = monthIndex(lastMonth) - firstIndex + 1;
    const plotX = margin + 13;
    const plotW = contentW - 18;
    const plotY = y + 3;
    const plotH = 35;
    const volumeY = plotY + plotH + 10;
    const volumeH = 13;
    const cellW = plotW / monthCount;
    const rowByMonth = new Map(rows.map(row => [row.month, row]));
    const maxVolume = Math.max(...rows.map(row => row.total));
    [0, 50, 100].forEach(value => {
      const gridY = plotY + plotH - value / 100 * plotH;
      doc.setDrawColor(...line); doc.line(plotX, gridY, plotX + plotW, gridY);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...faint);
      doc.text(`${value}%`, margin, gridY + 1.5);
    });
    doc.setDrawColor(...line); doc.line(plotX, volumeY + volumeH, plotX + plotW, volumeY + volumeH);
    const points = [];
    for (let index = 0; index < monthCount; index++) {
      const monthNumber = firstIndex + index;
      const monthDate = new Date(Math.floor(monthNumber / 12), monthNumber % 12 + 1, 1);
      const month = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`;
      const row = rowByMonth.get(month);
      const centerX = plotX + cellW * (index + 0.5);
      if (row) {
        const barW = Math.min(7, cellW * 0.55);
        const barHeight = maxVolume ? row.total / maxVolume * volumeH : 0;
        doc.setFillColor(...line);
        doc.rect(centerX - barW / 2, volumeY + volumeH - barHeight, barW, barHeight, 'F');
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...faint);
        doc.text(String(row.total), centerX, volumeY + volumeH - barHeight - 1, { align: 'center' });
        points.push({
          x: centerX,
          y: plotY + plotH - row.rate / 100 * plotH,
          row,
          monthIndex: monthNumber,
        });
      }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(...faint);
      doc.text(`${month.slice(5, 7)}/${month.slice(2, 4)}`, centerX, volumeY + volumeH + 4, { align: 'center' });
    }
    points.forEach((point, index) => {
      const previous = points[index - 1];
      if (previous && point.monthIndex - previous.monthIndex === 1) {
        doc.setDrawColor(...emerald);
        doc.line(previous.x, previous.y, point.x, point.y);
      }
      doc.setFillColor(...emeraldDk); doc.circle(point.x, point.y, 1.25, 'F');
    });
    y = volumeY + volumeH + 9;
    doc.setDrawColor(...emerald); doc.line(margin, y + 1, margin + 5, y + 1);
    doc.setFillColor(...emeraldDk); doc.circle(margin + 2.5, y + 1, 0.9, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...faint);
    doc.text('Taux de présence', margin + 7, y + 2);
    doc.setFillColor(...line); doc.rect(margin + 45, y - 0.5, 3, 3, 'F');
    doc.text(`Nombre de pointages (barres, échelle dédiée ; maximum ${maxVolume})`, margin + 50, y + 2, { maxWidth: contentW - 50 });
    y += 6;
    paragraph('Les mois sans pointages restent sans donnée ; aucun segment ne relie les mois de part et d’autre d’une lacune. Le dernier mois représenté peut être partiel.', {
      fontSize: 8, color: faint, after: 3,
    });
  };
  const drawProgrammeChart = rows => {
    if (!rows.length) {
      section('Comparaison visuelle par programme');
      paragraph('Pas assez de séances comparables pour tracer les évolutions par programme.');
      return;
    }
    section('Comparaison par programme');
    const drawLegend = () => {
      doc.setFillColor(...gold); doc.rect(margin, y - 2, 3, 3, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...faint);
      doc.text('3 séances précédentes', margin + 5, y + 0.5);
      doc.setFillColor(...emerald); doc.rect(margin + 47, y - 2, 3, 3, 'F');
      doc.text('3 séances récentes', margin + 52, y + 0.5);
      y += 7;
    };
    const drawScaleLabels = () => {
      [0, 50, 100].forEach(value => {
        const x = plotX + plotW * value / 100;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...faint);
        doc.text(`${value}%`, x, y, { align: 'center' });
      });
      y += 3;
    };
    drawLegend();
    const labelW = 47;
    const plotX = margin + labelW;
    const plotW = contentW - labelW - 28;
    const deltaX = plotX + plotW + 4;
    drawScaleLabels();
    rows.forEach(row => {
      if (ensureSpace(12)) {
        section('Comparaison par programme (suite)');
        drawLegend();
        drawScaleLabels();
      }
      const previousX = plotX + plotW * row.signal.previous.rate / 100;
      const recentX = plotX + plotW * row.signal.recent.rate / 100;
      const centerY = y + 4;
      [0, 50, 100].forEach(value => {
        const x = plotX + plotW * value / 100;
        doc.setDrawColor(...line); doc.line(x, y, x, y + 8);
      });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...ink);
      doc.text(row.programmeName, margin, centerY + 1, { maxWidth: labelW - 3 });
      doc.setDrawColor(...faint); doc.setLineWidth(0.7);
      doc.line(previousX, centerY, recentX, centerY);
      doc.setFillColor(...gold); doc.circle(previousX, centerY, 1.8, 'F');
      doc.setFillColor(...emerald); doc.circle(recentX, centerY, 1.8, 'F');
      const delta = row.signal.difference;
      const deltaLabel = `${delta > 0 ? '+' : ''}${delta} pts`;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
      doc.setTextColor(...(delta < -5 ? terracotta : delta > 5 ? emeraldDk : faint));
      doc.text(deltaLabel, deltaX, centerY + 1, { maxWidth: pageW - margin - deltaX });
      y += 11;
    });
    doc.setLineWidth(0.2);
    y += 4;
  };
  const drawCategoryChart = rows => {
    const visibleRows = rows.slice(0, 8);
    if (!visibleRows.length) {
      section('Présence par catégorie');
      paragraph('Aucune catégorie avec pointages à représenter.');
      return;
    }
    section('Présence par catégorie');
    const labelW = 45;
    const barX = margin + labelW;
    const barW = contentW - labelW - 23;
    visibleRows.forEach(row => {
      ensureSpace(10);
      const rate = row.total ? Math.round(row.present / row.total * 100) : 0;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...ink);
      doc.text(row.name, margin, y + 4, { maxWidth: labelW - 3 });
      doc.setFillColor(...line); doc.rect(barX, y, barW, 3, 'F');
      if (rate > 0) {
        doc.setFillColor(...emerald); doc.rect(barX, y, barW * rate / 100, 3, 'F');
      }
      doc.setFontSize(7); doc.setTextColor(...faint);
      doc.text(`${rate}%`, barX + barW + 2, y + 2.8);
      y += 9;
    });
    if (rows.length > visibleRows.length) {
      paragraph(`Graphique limité aux ${visibleRows.length} catégories ayant le plus de pointages ; le tableau détaillé présente toutes les catégories.`, {
        fontSize: 8, color: faint, after: 3,
      });
    } else {
      y += 4;
    }
  };

  section('Synthèse et lecture des résultats');
  if (!sessions.length) {
    paragraph('Aucune séance n’est disponible dans la portée et la période sélectionnées. Le rapport ne peut donc pas établir de tendance de présence.');
  } else if (!overall.total) {
    paragraph(`${sessions.length} séance(s) sont enregistrées, mais aucun pointage Présent ou Absent exploitable n’a été trouvé. Les taux et prévisions ne peuvent pas être interprétés pour cette période.`);
  } else {
    paragraph(
      `${sessions.length} séance(s) ont été analysées. ${overall.present} présence(s) ont été enregistrées sur ${overall.total} pointage(s), soit un taux global de ${overall.rate} %. Ce résultat décrit les pointages disponibles ; il ne renseigne pas, à lui seul, sur les raisons des présences ou absences.`
    );
    if (isGlobal) {
      paragraph('Le taux global ci-dessus décrit l’ensemble des pointages ; la comparaison de tendance est détaillée séparément par programme afin de ne pas confondre les calendriers et volumes d’activité.');
    } else if (signal) {
      const direction = signal.difference > 5
        ? `une hausse de ${signal.difference} points`
        : signal.difference < -5
          ? `une baisse de ${Math.abs(signal.difference)} points`
          : `une variation limitée à ${Math.abs(signal.difference)} point(s)`;
      paragraph(
        `Sur les trois dernières séances comparées aux trois précédentes, le taux est passé de ${signal.previous.rate} % à ${signal.recent.rate} %, soit ${direction}. C’est un signal descriptif à examiner avec le calendrier et le contexte des séances, et non une preuve de cause.`
      );
    } else {
      paragraph('Le nombre de séances est insuffisant pour comparer les trois dernières séances aux trois précédentes ; aucune conclusion de tendance à court terme n’est formulée.');
    }
  }

  section('Repères rapides');
  drawMetricCards([
    { label: 'Taux de présence', value: `${overall.rate} %`, color: emerald },
    { label: 'Pointages', value: overall.total, color: emeraldDk },
    { label: 'Séances', value: sessions.length, color: gold },
    { label: 'Couverture', value: coverage.rate === null ? '—' : `${coverage.rate} %`, color: terracotta },
  ]);
  drawMonthlyChart(trend.slice(-12));
  if (isGlobal) drawProgrammeChart(comparableProgrammeSignals);
  else drawCategoryChart(breakdowns.categories);

  addContentPage();
  section('Analyses détaillées');

  if (isGlobal) {
    section('Évolution comparée par programme');
    if (!comparableProgrammeSignals.length) {
      paragraph('Aucun programme ne dispose d’au moins six séances dans cette période pour comparer ses trois dernières séances aux trois précédentes.');
    } else {
      const increases = comparableProgrammeSignals.filter(row => row.signal.difference > 5).length;
      const decreases = comparableProgrammeSignals.filter(row => row.signal.difference < -5).length;
      const stable = comparableProgrammeSignals.length - increases - decreases;
      paragraph(
        `Parmi les ${comparableProgrammeSignals.length} programme(s) comparables, ${increases} sont en hausse, ${stable} relativement stables et ${decreases} en baisse. Chaque évolution compare le programme à son propre historique, sans agréger les six séances les plus récentes de programmes différents.`
      );
    }
    table(
      ['Programme', 'Séances', 'Périodes et taux comparés', 'Écart'],
      programmeSignals.map(row => [
        row.programmeName,
        String(row.sessions),
        row.signal
          ? `${fmtDate(row.previousRange[0])}–${fmtDate(row.previousRange[1])} (${row.signal.previous.rate} %) → ${fmtDate(row.recentRange[0])}–${fmtDate(row.recentRange[1])} (${row.signal.recent.rate} %)`
          : '—',
        row.signal
          ? `${row.signal.difference > 0 ? '+' : ''}${row.signal.difference} points`
          : 'Données insuffisantes',
      ]),
      [0.23, 0.12, 0.43, 0.20]
    );
    paragraph(
      'Les programmes avec moins de six séances dans la période restent visibles, mais ne sont pas inclus dans le décompte des hausses, stabilités et baisses.',
      { fontSize: 8.5, color: faint, after: 5 }
    );
  }

  section('Qualité et couverture des pointages');
  if (coverage.rate === null) {
    paragraph('Aucun membre attendu n’a été identifié pour calculer la couverture sur cette portée.');
  } else {
    paragraph(
      `La couverture est de ${coverage.rate} % : ${coverage.recorded} statut(s) Présent ou Absent enregistré(s) sur ${coverage.expected} attendu(s). ${coverage.incompleteSessions} séance(s) présentent au moins un statut manquant. Une couverture complète ne garantit pas qu’une absence saisie a été vérifiée.`
    );
  }
  paragraph(
    'Le calcul des membres attendus s’appuie sur les inscriptions actuelles au programme et les catégories historisées. Comme l’historique des inscriptions n’est pas conservé, les effectifs attendus des séances passées peuvent différer de la composition réelle de l’époque.',
    { fontSize: 8.5, color: faint, after: 5 }
  );

  section('Évolution mensuelle');
  paragraph(isGlobal
    ? 'Le taux mensuel global est calculé sur l’ensemble des pointages Présent ou Absent. Il décrit l’activité totale, mais peut aussi varier si la part des séances de chaque programme change ; lire cette série avec les évolutions par programme ci-dessus.'
    : 'Les taux ci-dessous sont calculés sur les pointages Présent ou Absent pris en compte pour chaque mois. Un nombre différent de séances ou de pointages peut modifier la comparaison.');
  table(
    ['Mois', 'Présences / pointages', 'Taux'],
    trend.slice(-12).map(row => [monthLabel(row.month), `${row.present} / ${row.total}`, `${row.rate} %`]),
    [0.42, 0.38, 0.20]
  );

  section('Projection indicative');
  if (isGlobal) {
    if (!canProject) {
      paragraph('Aucune projection future n’est affichée, car la période sélectionnée ne couvre pas la période actuelle.');
    } else {
      paragraph('Les projections sont calculées séparément pour chaque programme à partir de ses propres mois complets. Elles ne sont pas fusionnées en une prévision globale qui pourrait être influencée par la répartition des séances entre programmes.');
      table(
        ['Programme', 'Mois utilisés', 'Repère récent', 'Plage observée'],
        programmeForecasts.map(row => row.forecast
          ? [
            row.programmeName,
            `${monthLabel(row.forecast.months[0].month)} – ${monthLabel(row.forecast.months[row.forecast.months.length - 1].month)}`,
            `${row.forecast.expected} %`,
            `${row.forecast.lower}–${row.forecast.upper} %`,
          ]
          : [row.programmeName, '—', 'Non disponible', 'Six mois consécutifs requis']),
        [0.30, 0.32, 0.18, 0.20]
      );
      paragraph(
        'Chaque repère est la moyenne des taux mensuels des trois derniers mois complets du programme. La plage est celle observée sur les six mois, pas un intervalle de confiance ; il ne s’agit pas d’un modèle prédictif validé.',
        { fontSize: 8.5, color: faint, after: 5 }
      );
    }
  } else if (!forecast) {
    paragraph(
      !canProject
        ? 'Aucune projection future n’est affichée, car la période sélectionnée ne couvre pas la période actuelle.'
        : 'Projection non disponible : il faut six mois complets consécutifs de pointages pour établir ce repère local.'
    );
  } else {
    const direction = forecast.difference > 2
      ? `la moyenne des trois mois récents est supérieure de ${forecast.difference} points à celle des trois mois précédents`
      : forecast.difference < -2
        ? `la moyenne des trois mois récents est inférieure de ${Math.abs(forecast.difference)} points à celle des trois mois précédents`
        : 'les moyennes des deux groupes de trois mois sont proches';
    paragraph(
      `À titre de repère pour une prochaine période comparable, la moyenne des taux mensuels des trois derniers mois complets est de ${forecast.expected} %. Les six mois analysés vont de ${monthLabel(forecast.months[0].month)} à ${monthLabel(forecast.months[forecast.months.length - 1].month)} ; les taux observés vont de ${forecast.lower} % à ${forecast.upper} % ; ${direction}.`
    );
    paragraph(
      'Cette projection locale reprend la moyenne récente et la plage observée : ce n’est ni un intervalle de confiance ni un modèle prédictif validé. Elle ne tient pas compte de la saisonnalité, des changements de calendrier ou de lieu, ni d’événements futurs.',
      { fontSize: 8.5, color: faint, after: 5 }
    );
  }

  section('Catégories et lieux');
  paragraph('Ces répartitions décrivent les pointages observés. Les effectifs et le nombre de séances peuvent varier ; les écarts ne démontrent pas qu’une catégorie ou un lieu explique le niveau de présence.');
  table(
    ['Catégorie', 'Présences', 'Pointages', 'Taux'],
    breakdowns.categories.map(row => [
      row.name, String(row.present), String(row.total),
      `${row.total ? Math.round(row.present / row.total * 100) : 0} %`,
    ]),
    [0.42, 0.19, 0.19, 0.20]
  );
  table(
    ['Lieu', 'Séances', 'Présences / pointages', 'Taux'],
    breakdowns.places.map(row => [
      row.name, String(row.sessions), `${row.present} / ${row.total}`,
      `${row.total ? Math.round(row.present / row.total * 100) : 0} %`,
    ]),
    [0.38, 0.18, 0.26, 0.18]
  );

  section('Points de suivi proposés');
  const actions = [];
  const hasProgrammeDecline = comparableProgrammeSignals.some(row => row.signal.difference < -5);
  if (coverage.incompleteSessions) {
    actions.push(`Vérifier les statuts manquants dans les ${coverage.incompleteSessions} séance(s) incomplète(s) avant d’interpréter leurs taux.`);
  }
  if ((signal && signal.difference < -5) || (isGlobal && hasProgrammeDecline)) {
    const declinedProgrammes = comparableProgrammeSignals
      .filter(row => row.signal.difference < -5)
      .map(row => row.programmeName);
    actions.push(isGlobal
      ? `Examiner avec les responsables les programmes en baisse (${declinedProgrammes.join(', ')}) et leur contexte récent, sans attribuer automatiquement le recul à un facteur particulier.`
      : 'Examiner avec les responsables les changements de calendrier, de lieu ou d’organisation autour des séances récentes, sans attribuer automatiquement la baisse à un facteur particulier.');
  }
  if (scheduleDeviations.length) {
    actions.push(`Revoir les contraintes d’organisation des ${scheduleDeviations.length} séance(s) dont le début ou la fin s’écarte de l’horaire habituel observé.`);
  }
  if (!actions.length && sessions.length) {
    actions.push('Poursuivre la saisie régulière des pointages et comparer les prochains résultats sur le même périmètre.');
  }
  if (!sessions.length) actions.push('Enregistrer des séances et leurs pointages avant de tirer des conclusions.');
  actions.forEach(action => paragraph(`- ${action}`, { after: 2 }));

  const totalPages = doc.internal.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...line);
    doc.line(margin, pageH - 22, pageW - margin, pageH - 22);
    doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.setTextColor(...ink);
    doc.text(`Signé par ${d.profile.name} — ${isPresidentReadOnly() ? 'Collège des présidents' : 'Commission Administrative'}`, margin, pageH - 15);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...faint);
    doc.text(`Généré localement par Section Grand Medine le ${fmtDate(todayISO())} à ${nowTime()}`, margin, pageH - 10.5);
    doc.text(`Page ${page} / ${totalPages}`, pageW - margin, pageH - 10.5, { align: 'right' });
  }

  const slug = programmeId === 'global'
    ? 'global'
    : programmeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const filename = `supervision-${slug}-${period.slug}-${todayISO()}.pdf`;
  return { doc, filename };
}

function downloadSupervisionReport() {
  const programmeId = state.supervisionProgFilter || 'global';
  const period = supervisionPeriodRange(
    state.supervisionPeriodFilter || 'all',
    state.supervisionDateFrom,
    state.supervisionDateTo
  );
  if (!accountCanReadReportScope(programmeId)) {
    showToast('Cette portée ne fait pas partie des accès attribués à votre compte');
    return;
  }
  if (!period.valid) {
    showToast('Choisissez une période valide avant de générer le rapport');
    return;
  }
  if (programmeId !== 'global' && !state.data.programmes.some(programme => programme.id === programmeId)) {
    showToast('Le programme sélectionné n’existe plus');
    return;
  }
  const { doc, filename } = buildSupervisionReportDoc(programmeId, period);
  doc.save(filename);
  showToast('Rapport analytique de supervision téléchargé');
}
