import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../domain/providers/connection_provider.dart';
import '../../../domain/providers/demo_robot_provider.dart';
import '../../../domain/providers/l10n_provider.dart';
import '../../screens/simulator/simulator_screen.dart';

/// In the sample-data demo, gives [child] a simulated robot of its own. At any
/// other time it does nothing at all.
///
/// The child reads a separate provider world, so the app's real connection,
/// account and dogs are neither used nor changed by what is pressed in it.
class DemoHomeScope extends ConsumerStatefulWidget {
  const DemoHomeScope({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<DemoHomeScope> createState() => _DemoHomeScopeState();
}

class _DemoHomeScopeState extends ConsumerState<DemoHomeScope> {
  DemoRobot? _robot;

  @override
  void dispose() {
    _robot?.dispose();
    super.dispose();
  }

  /// The old container may still be in use by widgets leaving the tree.
  void _drop() {
    final old = _robot;
    _robot = null;
    if (old != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
    }
  }

  @override
  Widget build(BuildContext context) {
    final demo = ref.watch(connectionProvider.select((c) => c.isDemoMode));
    ref.listen(
        l10nProvider, (_, __) => _robot?.container.invalidate(l10nProvider));
    if (!demo) {
      _drop();
      return widget.child;
    }
    final robot = _robot ??= DemoRobot(
      page: ref.read(simulatorPageFactoryProvider)(),
      l10n: () => ref.read(l10nProvider),
      fullScreen: SimulatorScreen.open,
    );
    return UncontrolledProviderScope(
      container: robot.container,
      child: widget.child,
    );
  }
}
