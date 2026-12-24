import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:twiggy_genie_app/main.dart';

void main() {
  test('TwiggyGenieApp uses exact #0B0714 background color', () {
    expect(kBgColor, const Color(0xFF0B0714));
  });
}
