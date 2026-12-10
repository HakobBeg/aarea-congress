package am.aarea.checkin;

enum LabelSize {
    SMALL(40, 30),
    LARGE(75, 47);

    final int widthMm;
    final int heightMm;

    LabelSize(int widthMm, int heightMm) {
        this.widthMm = widthMm;
        this.heightMm = heightMm;
    }

    @Override public String toString() {
        return widthMm + " × " + heightMm + " mm";
    }
}
