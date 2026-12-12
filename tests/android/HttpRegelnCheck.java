package de.tourentagebuch.app;

import java.util.Arrays;

/** 2.52.1: Weiterleitungsregeln von Native.http (HttpRegeln) ohne Android. */
public class HttpRegelnCheck {
    static void check(boolean ok, String msg) { if (!ok) { System.out.println("FEHLER: " + msg); System.exit(1); } }

    public static void main(String[] a) {
        for (String n : new String[]{"Cookie", "cookie", "COOKIE", "apptoken", "AppToken", "Authorization", "authorization", "Proxy-Authorization", "X-Auth-Token"}) check(HttpRegeln.geheim(n), "geheim: " + n);
        for (String n : new String[]{"Accept", "User-Agent", "appPlatform", "appname", "Content-Type", "", null}) check(!HttpRegeln.geheim(n), "nicht geheim: " + n);
        check(HttpRegeln.hatGeheimes(Arrays.asList("Accept", "apptoken")) && !HttpRegeln.hatGeheimes(Arrays.asList("Accept", "User-Agent")) && !HttpRegeln.hatGeheimes(null), "hatGeheimes");
        // gleicher Ursprung
        check(HttpRegeln.gleicherUrsprung("https://a.example/x", "https://a.example/y?z=1"), "gleicher Host und Pfad anders");
        check(HttpRegeln.gleicherUrsprung("https://A.example/x", "https://a.EXAMPLE:443/y"), "Groß-/Kleinschreibung und Standardport");
        check(!HttpRegeln.gleicherUrsprung("https://a.example/x", "https://b.example/x"), "anderer Host");
        check(!HttpRegeln.gleicherUrsprung("https://a.example/x", "http://a.example/x"), "Herabstufung auf http ist ein anderer Ursprung");
        check(!HttpRegeln.gleicherUrsprung("https://a.example/x", "https://a.example:8443/x"), "anderer Port");
        check(!HttpRegeln.gleicherUrsprung("https://a.example/x", "https://a.example.evil.org/x") && !HttpRegeln.gleicherUrsprung("https://a.example/x", "https://evil.org/a.example"), "ähnlicher Host");
        check(!HttpRegeln.gleicherUrsprung("https://a.example/x", "nicht gültig") && !HttpRegeln.gleicherUrsprung(null, "https://a.example") , "Unlesbares gilt als verschieden");
        // Ziel auflösen
        check("https://a.example/neu".equals(HttpRegeln.aufloesen("https://a.example/alt/x", "/neu")), "absoluter Pfad");
        check("https://a.example/alt/neu".equals(HttpRegeln.aufloesen("https://a.example/alt/x", "neu")), "relativer Pfad");
        check("https://b.example/z".equals(HttpRegeln.aufloesen("https://a.example/alt", "https://b.example/z")), "anderer Host");
        check("https://b.example/z".equals(HttpRegeln.aufloesen("https://a.example/alt", "//b.example/z")), "schemarelativ");
        check(HttpRegeln.aufloesen("https://a.example/alt", "file:///data/x") == null && HttpRegeln.aufloesen("https://a.example/alt", "javascript:alert(1)") == null && HttpRegeln.aufloesen("https://a.example/alt", "intent://x#Intent;end") == null, "nur http(s)");
        check(HttpRegeln.aufloesen("https://a.example/alt", "ht tp://") == null && HttpRegeln.aufloesen(null, "/x") == null, "Unsinn");
        // Umleitungscodes
        for (int c : new int[]{301, 302, 303, 307, 308}) check(HttpRegeln.istUmleitung(c), "Umleitung " + c);
        for (int c : new int[]{200, 304, 300, 305, 400, 500}) check(!HttpRegeln.istUmleitung(c), "keine Umleitung " + c);
        check(HttpRegeln.wirdGet(301) && HttpRegeln.wirdGet(302) && HttpRegeln.wirdGet(303) && !HttpRegeln.wirdGet(307) && !HttpRegeln.wirdGet(308), "wirdGet");
        System.out.println("OK");
    }
}
