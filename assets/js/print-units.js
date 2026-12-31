(() => {
  const pointsPerInch = 72;
  const millimetersPerInch = 25.4;
  const a4Millimeters = Object.freeze({ width: 210, height: 297 });
  const millimetersToPoints = value => value / millimetersPerInch * pointsPerInch;
  window.LetherelPrintUnits = { a4Millimeters, pointsPerInch, millimetersPerInch, millimetersToPoints };
})();
