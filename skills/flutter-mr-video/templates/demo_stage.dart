// Generic stage: nothing here depends on the app. The app's screen comes in through [phoneChild].
import "package:flutter/material.dart";

const Size demoStageSize = Size(1080, 1920);
const Size demoPhoneSize = Size(390, 844);
const double demoPhoneScale = 1.8;
const Offset demoCameraCenter = Offset(540, 1140);

/// Data for the first screen. Comes from `build/demo_video/meta.json` (the `meta` command).
class DemoMeta {
  const DemoMeta({
    required this.appName,
    required this.title,
    required this.summary,
    required this.lang,
    required this.logoPath,
    required this.mr,
    required this.openedBy,
    required this.commitAuthors,
  });

  factory DemoMeta.fromJson(Map<String, dynamic> json) => DemoMeta(
    appName: json["appName"] as String,
    title: json["title"] as String,
    summary: (json["summary"] as String?) ?? "",
    lang: (json["lang"] as String?) ?? "en",
    logoPath: json["logoPath"] as String,
    mr: (json["mr"] as String?) ?? "",
    openedBy: (json["openedBy"] as String?) ?? "",
    commitAuthors: List<String>.from((json["commitAuthors"] as List?) ?? const []),
  );

  final String appName;
  final String title;
  final String summary;
  final String lang;
  final String logoPath;

  /// MR number, without the "#".
  final String mr;

  /// Who opened the MR. Not the app's author.
  final String openedBy;

  /// Who committed to the MR, without repeating who opened it.
  final List<String> commitAuthors;

  // The video is always in English, so the labels are fixed.
  String get badge => "WHAT'S NEW";
  String get mrLabel => "MERGE REQUEST #$mr";
  String get openedByLabel => "Opened by";

  /// "Commits by Ana, Bruno and Carla" (up to 3 names, then "and N more").
  String get commitsLine {
    if (commitAuthors.isEmpty) return "";
    final String names;
    if (commitAuthors.length == 1) {
      names = commitAuthors.first;
    } else if (commitAuthors.length <= 3) {
      names = "${commitAuthors.sublist(0, commitAuthors.length - 1).join(", ")} and ${commitAuthors.last}";
    } else {
      names = "${commitAuthors.take(3).join(", ")} and ${commitAuthors.length - 3} more";
    }
    return "Commits by $names";
  }
}

class DemoCaption {
  const DemoCaption({required this.title, required this.subtitle});

  final String title;
  final String subtitle;
}

class DemoState extends ChangeNotifier {
  DemoCaption? caption;

  /// 0 to 1: opacity of the first screen (logo, what changed, who opened the MR).
  double introOpacity = 0;

  /// 0 to 1: the video fades to black at the end. No logo.
  double fadeProgress = 0;

  double cameraScale = 1;
  Offset cameraFocus = demoCameraCenter;

  Offset? touchPosition;
  bool touchPressed = false;

  void refresh() => notifyListeners();

  Matrix4 get cameraMatrix {
    return Matrix4.identity()
      ..translateByDouble(demoCameraCenter.dx, demoCameraCenter.dy, 0, 1)
      ..scaleByDouble(cameraScale, cameraScale, 1, 1)
      ..translateByDouble(-cameraFocus.dx, -cameraFocus.dy, 0, 1);
  }
}

class DemoStage extends StatelessWidget {
  const DemoStage({
    super.key,
    required this.state,
    required this.boundaryKey,
    required this.meta,
    required this.logo,
    required this.phoneChild,
    required this.brand,
    required this.brandDark,
  });

  final DemoState state;
  final GlobalKey boundaryKey;
  final DemoMeta meta;
  final Widget logo;
  final Widget phoneChild;
  final Color brand;
  final Color brandDark;

  @override
  Widget build(BuildContext context) {
    // Transparent Material: provides the default text style outside any route.
    return Material(
      type: MaterialType.transparency,
      child: RepaintBoundary(
      key: boundaryKey,
      child: SizedBox.fromSize(
        size: demoStageSize,
        child: ListenableBuilder(
          listenable: state,
          builder: (context, _) {
            return Stack(
              children: [
                Positioned.fill(child: ColoredBox(color: brand)),
                Positioned.fill(
                  child: ClipRect(
                    child: Transform(
                      transform: state.cameraMatrix,
                      child: Center(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 240),
                          child: _DemoPhone(
                            bezel: brandDark,
                            child: phoneChild,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 0,
                  right: 0,
                  top: 0,
                  child: IgnorePointer(
                    child: _CaptionBand(caption: state.caption, color: brand),
                  ),
                ),
                if (state.touchPosition != null)
                  IgnorePointer(
                    child: Stack(
                      children: [
                        _TouchDot(
                          position: state.touchPosition!,
                          pressed: state.touchPressed,
                          brand: brand,
                          brandDark: brandDark,
                        ),
                      ],
                    ),
                  ),
                if (state.introOpacity > 0)
                  Positioned.fill(
                    child: IgnorePointer(
                      child: Opacity(
                        opacity: state.introOpacity,
                        child: _IntroScene(
                          meta: meta,
                          logo: logo,
                          color: brandDark,
                        ),
                      ),
                    ),
                  ),
                if (state.fadeProgress > 0)
                  Positioned.fill(
                    child: IgnorePointer(
                      child: ColoredBox(
                        color: Colors.black.withValues(alpha: state.fadeProgress),
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ),
      ),
    );
  }
}

class _DemoPhone extends StatelessWidget {
  const _DemoPhone({required this.bezel, required this.child});

  final Color bezel;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    const bezelWidth = 14.0;
    final phoneWidth = demoPhoneSize.width * demoPhoneScale;
    final phoneHeight = demoPhoneSize.height * demoPhoneScale;

    return Container(
      width: phoneWidth + bezelWidth * 2,
      height: phoneHeight + bezelWidth * 2,
      padding: const EdgeInsets.all(bezelWidth),
      decoration: BoxDecoration(
        color: bezel,
        borderRadius: BorderRadius.circular(72),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(58),
        child: FittedBox(
          fit: BoxFit.fill,
          child: SizedBox.fromSize(
            size: demoPhoneSize,
            child: MediaQuery(
              data: const MediaQueryData(
                size: demoPhoneSize,
                devicePixelRatio: 3,
                padding: EdgeInsets.only(top: 47, bottom: 34),
              ),
              // [child] is already the app's Navigator (the stage enters through the
              // MaterialApp builder), so dialogs and sheets open inside the phone.
              // White background: screens without a Scaffold would show the phone bezel.
              child: ColoredBox(color: Colors.white, child: child),
            ),
          ),
        ),
      ),
    );
  }
}

class _CaptionBand extends StatelessWidget {
  const _CaptionBand({required this.caption, required this.color});

  final DemoCaption? caption;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return Container(
      height: 280,
      padding: const EdgeInsets.fromLTRB(64, 96, 64, 0),
      color: color,
      child: AnimatedSwitcher(
        duration: const Duration(milliseconds: 200),
        layoutBuilder: (currentChild, previousChildren) => Stack(
          alignment: Alignment.topLeft,
          children: [...previousChildren, ?currentChild],
        ),
        child: caption == null
            ? const SizedBox.shrink()
            : Column(
                key: ValueKey(caption!.title),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    caption!.title,
                    style: textTheme.headlineMedium?.copyWith(
                      color: Colors.white,
                      fontSize: 56,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    caption!.subtitle,
                    style: textTheme.bodyLarge?.copyWith(
                      color: Colors.white.withValues(alpha: 0.9),
                      fontSize: 34,
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}

class _TouchDot extends StatelessWidget {
  const _TouchDot({
    required this.position,
    required this.pressed,
    required this.brand,
    required this.brandDark,
  });

  final Offset position;
  final bool pressed;
  final Color brand;
  final Color brandDark;

  @override
  Widget build(BuildContext context) {
    final diameter = pressed ? 84.0 : 116.0;

    return Positioned(
      left: position.dx - diameter / 2,
      top: position.dy - diameter / 2,
      child: Container(
        width: diameter,
        height: diameter,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: pressed
              ? brand.withValues(alpha: 0.9)
              : brandDark.withValues(alpha: 0.55),
          border: Border.all(color: Colors.white, width: 8),
        ),
      ),
    );
  }
}

/// First screen: logo, app name, what changed and who opened the MR.
class _IntroScene extends StatelessWidget {
  const _IntroScene({
    required this.meta,
    required this.logo,
    required this.color,
  });

  final DemoMeta meta;
  final Widget logo;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;

    return ColoredBox(
      color: color,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 80),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            logo,
            const SizedBox(height: 48),
            Text(
              meta.appName,
              textAlign: TextAlign.center,
              maxLines: 2,
              style: textTheme.displaySmall?.copyWith(
                color: Colors.white.withValues(alpha: 0.85),
                fontSize: 52,
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 72),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 14),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(48),
              ),
              child: Text(
                meta.badge,
                style: textTheme.titleMedium?.copyWith(
                  color: color,
                  fontSize: 34,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 2,
                ),
              ),
            ),
            const SizedBox(height: 36),
            Text(
              meta.title,
              textAlign: TextAlign.center,
              maxLines: 4,
              overflow: TextOverflow.ellipsis,
              style: textTheme.displayMedium?.copyWith(
                color: Colors.white,
                fontSize: 80,
                height: 1.08,
                fontWeight: FontWeight.w800,
              ),
            ),
            if (meta.summary.isNotEmpty) ...[
              const SizedBox(height: 32),
              Text(
                meta.summary,
                textAlign: TextAlign.center,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: textTheme.bodyLarge?.copyWith(
                  color: Colors.white.withValues(alpha: 0.85),
                  fontSize: 40,
                  height: 1.25,
                ),
              ),
            ],
            if (meta.openedBy.isNotEmpty) ...[
              const SizedBox(height: 72),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 10),
                decoration: BoxDecoration(
                  border: Border.all(color: Colors.white.withValues(alpha: 0.6), width: 3),
                  borderRadius: BorderRadius.circular(48),
                ),
                child: Text(
                  meta.mrLabel,
                  style: textTheme.titleMedium?.copyWith(
                    color: Colors.white,
                    fontSize: 32,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 2,
                  ),
                ),
              ),
              const SizedBox(height: 28),
              Text(
                meta.openedByLabel,
                style: textTheme.bodyMedium?.copyWith(
                  color: Colors.white.withValues(alpha: 0.6),
                  fontSize: 30,
                  letterSpacing: 2,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                meta.openedBy,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: textTheme.titleLarge?.copyWith(
                  color: Colors.white,
                  fontSize: 48,
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (meta.commitsLine.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  meta.commitsLine,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.bodyMedium?.copyWith(
                    color: Colors.white.withValues(alpha: 0.75),
                    fontSize: 32,
                  ),
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

